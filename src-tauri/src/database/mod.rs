//! SQLite storage: opening, versioned migrations, backups and restore.
//!
//! Migrations are plain SQL files in `src-tauri/migrations`, applied in order
//! inside one transaction each. The applied version is kept in
//! `PRAGMA user_version`. A database written by a newer app version is never
//! touched (the app refuses to open it instead of risking data loss).

pub mod entities;

use crate::error::{AppError, AppResult};
use chrono::Utc;
use rusqlite::{Connection, MAIN_DB};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

pub const MIGRATIONS: &[(i64, &str, &str)] = &[
    (1, "initial schema", include_str!("../../migrations/0001_initial.sql")),
    (2, "default content", include_str!("../../migrations/0002_seed.sql")),
];

pub fn latest_version() -> i64 {
    MIGRATIONS.last().map(|m| m.0).unwrap_or(0)
}

pub struct Db {
    conn: Mutex<Connection>,
    pub path: PathBuf,
    pub backup_dir: PathBuf,
}

/// What happened while opening the database. Shown on the Diagnostics page.
#[derive(Debug, Clone, Default, serde::Serialize, ts_rs::TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct StartupReport {
    pub schema_version: i64,
    pub migrated_from: Option<i64>,
    pub pre_migration_backup: Option<String>,
    pub recovered_from_corruption: Option<String>,
    pub warnings: Vec<String>,
}

pub fn configure(conn: &Connection) -> AppResult<()> {
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "busy_timeout", 5000)?;
    // WAL is not available for in-memory databases; ignore the result there.
    let _ = conn.pragma_update_and_check(None, "journal_mode", "WAL", |r| r.get::<_, String>(0));
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    Ok(())
}

pub fn schema_version(conn: &Connection) -> AppResult<i64> {
    Ok(conn.pragma_query_value(None, "user_version", |r| r.get(0))?)
}

/// Applies every migration newer than the database. Each runs in its own
/// transaction, so a failure leaves the database at the last good version.
pub fn migrate(conn: &mut Connection) -> AppResult<Option<i64>> {
    let current = schema_version(conn)?;
    let latest = latest_version();
    if current > latest {
        return Err(AppError::Unavailable(format!(
            "This database uses schema version {current}, but this copy of AS2 Tracker only understands up to {latest}. Install the newer version again, or restore an older backup."
        )));
    }
    if current == latest {
        return Ok(None);
    }
    for (version, name, sql) in MIGRATIONS.iter().filter(|m| m.0 > current) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql).map_err(|e| {
            AppError::Validation(format!("Migration {version} ({name}) failed: {e}"))
        })?;
        tx.pragma_update(None, "user_version", version)?;
        tx.commit()?;
        tracing::info!(version, name, "applied migration");
    }
    Ok(Some(current))
}

fn integrity_ok(conn: &Connection) -> bool {
    conn.query_row("PRAGMA quick_check", [], |r| r.get::<_, String>(0))
        .map(|s| s == "ok")
        .unwrap_or(false)
}

impl Db {
    /// Opens (or creates) the database file, recovering from corruption and
    /// migrating it to the latest schema.
    pub fn open(path: &Path, backup_dir: &Path) -> AppResult<(Db, StartupReport)> {
        std::fs::create_dir_all(backup_dir)?;
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let mut report = StartupReport::default();

        let mut conn = match Connection::open(path) {
            Ok(c) if integrity_ok(&c) => c,
            other => {
                drop(other);
                let moved = quarantine(path)?;
                report.recovered_from_corruption = Some(moved.display().to_string());
                report.warnings.push(format!(
                    "The database failed its integrity check. The damaged file was kept at {} and {}.",
                    moved.display(),
                    match newest_backup(backup_dir) {
                        Some(b) => {
                            std::fs::copy(&b, path)?;
                            format!("the newest backup ({}) was restored", b.display())
                        }
                        None => "a new empty database was created".to_string(),
                    }
                ));
                Connection::open(path)?
            }
        };
        configure(&conn)?;

        let before = schema_version(&conn)?;
        if before > 0 && before < latest_version() {
            let dest = backup_dir.join(format!("pre-migration-v{before}-{}.db", stamp()));
            conn.backup(MAIN_DB, &dest, None)?;
            report.pre_migration_backup = Some(dest.display().to_string());
        }
        report.migrated_from = migrate(&mut conn)?;
        report.schema_version = schema_version(&conn)?;

        Ok((
            Db { conn: Mutex::new(conn), path: path.to_path_buf(), backup_dir: backup_dir.to_path_buf() },
            report,
        ))
    }

    /// In-memory database for tests.
    pub fn memory() -> AppResult<Db> {
        let mut conn = Connection::open_in_memory()?;
        configure(&conn)?;
        migrate(&mut conn)?;
        Ok(Db { conn: Mutex::new(conn), path: PathBuf::from(":memory:"), backup_dir: std::env::temp_dir() })
    }

    pub fn conn(&self) -> MutexGuard<'_, Connection> {
        // A panic while holding the lock cannot leave SQLite half-written
        // (transactions roll back), so recovering the guard is safe.
        self.conn.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Writes a consistent copy of the live database.
    pub fn backup(&self, label: &str) -> AppResult<PathBuf> {
        let label = crate::security::safe_file_name(label)?;
        let dest = self.backup_dir.join(format!("{label}-{}.db", stamp()));
        self.conn().backup(MAIN_DB, &dest, None)?;
        Ok(dest)
    }

    /// Replaces the live database with a backup file, then migrates it.
    /// A safety backup of the current data is written first.
    pub fn restore(&self, src: &Path) -> AppResult<PathBuf> {
        let probe = Connection::open(src)?;
        if !integrity_ok(&probe) {
            return Err(AppError::Validation("That backup file is damaged or is not an AS2 Tracker database.".into()));
        }
        let v = schema_version(&probe)?;
        let has_tables: bool = probe
            .query_row("SELECT count(*) FROM sqlite_master WHERE name='characters'", [], |r| r.get::<_, i64>(0))
            .map(|n| n > 0)?;
        drop(probe);
        if v == 0 || !has_tables {
            return Err(AppError::Validation("That file is not an AS2 Tracker backup.".into()));
        }
        if v > latest_version() {
            return Err(AppError::Validation("That backup comes from a newer version of AS2 Tracker.".into()));
        }
        let safety = self.backup("before-restore")?;
        let mut conn = self.conn();
        conn.restore(MAIN_DB, src, None::<fn(rusqlite::backup::Progress)>)?;
        configure(&conn)?;
        migrate(&mut conn)?;
        Ok(safety)
    }

    /// Daily automatic backup, keeping the newest `keep` files.
    pub fn auto_backup(&self, keep: usize) -> AppResult<Option<PathBuf>> {
        let newest = list_backups(&self.backup_dir, "auto-");
        let due = match newest.first() {
            Some((_, modified)) => modified.elapsed().map(|e| e.as_secs() > 20 * 3600).unwrap_or(true),
            None => true,
        };
        let made = if due { Some(self.backup("auto")?) } else { None };
        for (old, _) in list_backups(&self.backup_dir, "auto-").into_iter().skip(keep.max(1)) {
            let _ = std::fs::remove_file(old);
        }
        Ok(made)
    }
}

fn stamp() -> String {
    Utc::now().format("%Y%m%d-%H%M%S").to_string()
}

fn quarantine(path: &Path) -> AppResult<PathBuf> {
    let dest = path.with_file_name(format!("as2-tracker.damaged-{}.db", stamp()));
    if path.exists() {
        std::fs::rename(path, &dest)?;
        for ext in ["-wal", "-shm"] {
            let side = PathBuf::from(format!("{}{ext}", path.display()));
            if side.exists() {
                let _ = std::fs::rename(&side, PathBuf::from(format!("{}{ext}", dest.display())));
            }
        }
    }
    Ok(dest)
}

/// Backups whose file name starts with `prefix`, newest first.
pub fn list_backups(dir: &Path, prefix: &str) -> Vec<(PathBuf, std::time::SystemTime)> {
    let mut out: Vec<_> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_string();
            n.starts_with(prefix) && n.ends_with(".db")
        })
        .filter_map(|e| Some((e.path(), e.metadata().ok()?.modified().ok()?)))
        .collect();
    out.sort_by(|a, b| b.1.cmp(&a.1));
    out
}

fn newest_backup(dir: &Path) -> Option<PathBuf> {
    list_backups(dir, "").into_iter().map(|b| b.0).next()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_apply_to_empty_db_and_are_idempotent() {
        let mut c = Connection::open_in_memory().unwrap();
        configure(&c).unwrap();
        assert_eq!(migrate(&mut c).unwrap(), Some(0));
        assert_eq!(schema_version(&c).unwrap(), latest_version());
        assert_eq!(migrate(&mut c).unwrap(), None);
        let fk: i64 = c.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| r.get(0)).unwrap();
        assert_eq!(fk, 0);
        let tasks: i64 = c.query_row("SELECT count(*) FROM daily_tasks", [], |r| r.get(0)).unwrap();
        assert!(tasks > 0);
    }

    #[test]
    fn refuses_newer_schema() {
        let mut c = Connection::open_in_memory().unwrap();
        c.pragma_update(None, "user_version", latest_version() + 1).unwrap();
        assert!(matches!(migrate(&mut c), Err(AppError::Unavailable(_))));
    }

    #[test]
    fn upgrades_from_v1_keeping_data_and_backs_up() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("db.sqlite");
        {
            let c = Connection::open(&path).unwrap();
            c.execute_batch(MIGRATIONS[0].2).unwrap();
            c.pragma_update(None, "user_version", 1).unwrap();
            c.execute("INSERT INTO characters (name) VALUES ('Kept')", []).unwrap();
        }
        let (db, report) = Db::open(&path, &dir.path().join("backups")).unwrap();
        assert_eq!(report.migrated_from, Some(1));
        assert!(report.pre_migration_backup.is_some());
        let name: String = db.conn().query_row("SELECT name FROM characters", [], |r| r.get(0)).unwrap();
        assert_eq!(name, "Kept");
    }

    #[test]
    fn recovers_from_corrupt_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("db.sqlite");
        std::fs::write(&path, b"this is not a database at all, just junk bytes....").unwrap();
        let (db, report) = Db::open(&path, &dir.path().join("backups")).unwrap();
        assert!(report.recovered_from_corruption.is_some());
        assert_eq!(schema_version(&db.conn()).unwrap(), latest_version());
        // The damaged file is kept, never deleted.
        let kept = std::fs::read_dir(dir.path()).unwrap().flatten().any(|e| e.file_name().to_string_lossy().contains("damaged"));
        assert!(kept);
    }

    #[test]
    fn backup_and_restore_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let (db, _) = Db::open(&dir.path().join("db.sqlite"), &dir.path().join("b")).unwrap();
        db.conn().execute("INSERT INTO characters (name) VALUES ('Before')", []).unwrap();
        let file = db.backup("manual").unwrap();
        db.conn().execute("DELETE FROM characters", []).unwrap();
        db.restore(&file).unwrap();
        let n: i64 = db.conn().query_row("SELECT count(*) FROM characters", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);
        let junk = dir.path().join("junk.db");
        std::fs::write(&junk, b"junk").unwrap();
        assert!(db.restore(&junk).is_err());
    }
}
