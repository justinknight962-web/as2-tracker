//! Compatibility with the app's earlier name, "AION Nexus".
//!
//! Version 0.1.0 was first built as "AION Nexus" (identifier
//! `io.github.aionnexus.companion`, database `aion-nexus.db`, file formats
//! `aion-nexus.*.v1`). This module lets files exported by that build be
//! imported, and copies its data folder on the first start of the renamed app.

use std::fs;
use std::path::{Path, PathBuf};

/// The app-data folder name used before the rename.
pub const LEGACY_IDENTIFIER: &str = "io.github.aionnexus.companion";
/// The database file name used before the rename.
pub const LEGACY_DB_FILE: &str = "aion-nexus.db";
/// Folders inside the data folder that are copied along with the database.
const LEGACY_FOLDERS: &[&str] = &["backups", "maps"];

/// True when `found` is the `expected` file format, or the same format under
/// the old name (`aion-nexus.backup.v1` for `as2-tracker.backup.v1`).
pub fn format_ok(found: &str, expected: &str) -> bool {
    found == expected
        || expected
            .strip_prefix("as2-tracker.")
            .is_some_and(|rest| found.strip_prefix("aion-nexus.") == Some(rest))
}

/// Copies the data of the earlier "AION Nexus" app into `data` when `data`
/// has no database yet and the old folder next to it has one.
///
/// The database is copied with SQLite's backup API, so changes still in its
/// write-ahead log are included. The `backups` and `maps` folders are copied
/// file by file. The old folder is never changed or deleted.
///
/// Returns the folder that was copied, or `None` when there was nothing to do.
pub fn copy_legacy_data(data: &Path, db_file: &str) -> Result<Option<PathBuf>, String> {
    if data.join(db_file).exists() {
        return Ok(None);
    }
    let Some(old) = data.parent().map(|p| p.join(LEGACY_IDENTIFIER)) else {
        return Ok(None);
    };
    let old_db = old.join(LEGACY_DB_FILE);
    if old == data || !old_db.is_file() {
        return Ok(None);
    }
    fs::create_dir_all(data).map_err(|e| format!("could not create {}: {e}", data.display()))?;
    let src = rusqlite::Connection::open_with_flags(&old_db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("could not open {}: {e}", old_db.display()))?;
    let tmp = data.join(format!("{db_file}.copying"));
    let _ = fs::remove_file(&tmp);
    src.backup(rusqlite::MAIN_DB, &tmp, None)
        .map_err(|e| format!("could not copy {}: {e}", old_db.display()))?;
    drop(src);
    for folder in LEGACY_FOLDERS {
        let from = old.join(folder);
        let Ok(entries) = fs::read_dir(&from) else { continue };
        let to = data.join(folder);
        fs::create_dir_all(&to).map_err(|e| format!("could not create {}: {e}", to.display()))?;
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() && !to.join(entry.file_name()).exists() {
                fs::copy(&path, to.join(entry.file_name())).map_err(|e| format!("could not copy {}: {e}", path.display()))?;
            }
        }
    }
    // Only now does the database appear under its real name, so a failed copy
    // is retried on the next start instead of leaving a half-copied folder in use.
    fs::rename(&tmp, data.join(db_file)).map_err(|e| format!("could not finish copying the database: {e}"))?;
    Ok(Some(old))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    #[test]
    fn old_and_new_format_names_are_accepted() {
        assert!(format_ok("as2-tracker.backup.v1", "as2-tracker.backup.v1"));
        assert!(format_ok("aion-nexus.backup.v1", "as2-tracker.backup.v1"));
        assert!(!format_ok("aion-nexus.build.v1", "as2-tracker.backup.v1"));
        assert!(!format_ok("aion-nexus.backup.v2", "as2-tracker.backup.v1"));
        assert!(!format_ok("something-else.backup.v1", "as2-tracker.backup.v1"));
        assert!(!format_ok("", "as2-tracker.backup.v1"));
    }

    /// Returns the old folder and a still-open connection, as if the old app were running.
    fn make_old_folder(root: &Path) -> (PathBuf, Connection) {
        let old = root.join(LEGACY_IDENTIFIER);
        fs::create_dir_all(old.join("backups")).unwrap();
        fs::create_dir_all(old.join("maps")).unwrap();
        let c = Connection::open(old.join(LEGACY_DB_FILE)).unwrap();
        c.pragma_update(None, "journal_mode", "WAL").unwrap();
        c.execute_batch("PRAGMA wal_autocheckpoint = 0; CREATE TABLE t (name TEXT); INSERT INTO t VALUES ('Aria');").unwrap();
        fs::write(old.join("backups").join("auto-1.db"), b"backup").unwrap();
        fs::write(old.join("maps").join("region.png"), b"png").unwrap();
        (old, c)
    }

    #[test]
    fn copies_the_old_folder_once_and_leaves_it_alone() {
        let root = tempfile::tempdir().unwrap();
        // While `_open` lives, the row is only in the old database's WAL file.
        let (old, _open) = make_old_folder(root.path());
        let data = root.path().join("io.github.as2tracker.companion");

        let copied = copy_legacy_data(&data, "as2-tracker.db").unwrap();
        assert_eq!(copied.as_deref(), Some(old.as_path()));
        let c = Connection::open(data.join("as2-tracker.db")).unwrap();
        let name: String = c.query_row("SELECT name FROM t", [], |r| r.get(0)).unwrap();
        assert_eq!(name, "Aria");
        assert_eq!(fs::read(data.join("backups").join("auto-1.db")).unwrap(), b"backup");
        assert_eq!(fs::read(data.join("maps").join("region.png")).unwrap(), b"png");
        assert!(!data.join("as2-tracker.db.copying").exists());
        assert!(old.join(LEGACY_DB_FILE).exists(), "the old database must be kept");

        // A second start finds the new database and copies nothing.
        assert_eq!(copy_legacy_data(&data, "as2-tracker.db").unwrap(), None);
    }

    #[test]
    fn does_nothing_without_an_old_folder() {
        let root = tempfile::tempdir().unwrap();
        let data = root.path().join("io.github.as2tracker.companion");
        assert_eq!(copy_legacy_data(&data, "as2-tracker.db").unwrap(), None);
        assert!(!data.exists());
    }
}
