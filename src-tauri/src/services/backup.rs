//! Whole-database JSON export/import, character and build files, and CSV
//! helpers. Imports are validated and previewed; a replace-import always
//! writes a database backup first and runs in one transaction.

use crate::database::entities::{Build, BuildItem, Character, CharacterStat, ListFilter, MarketItem, MarketPrice, Quest, QuestObjective, Record};
use crate::database::{latest_version, schema_version};
use crate::error::{AppError, AppResult};
use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeMap;
use ts_rs::TS;

pub const BACKUP_FORMAT: &str = "as2-tracker.backup.v1";
pub const CHARACTER_FORMAT: &str = "as2-tracker.character.v1";
pub const BUILD_FORMAT: &str = "as2-tracker.build.v1";
pub const SETTINGS_FORMAT: &str = "as2-tracker.settings.v1";

/// Tables in dependency order (parents first). Reverse order for deletes.
pub const TABLES: &[&str] = &[
    "app_settings", "data_sources", "import_history", "characters", "character_stats", "builds", "build_items", "encounters",
    "combat_events", "quests", "map_regions", "map_markers", "quest_objectives", "pets", "pet_attempts", "collections",
    "collection_items", "bosses", "boss_observations", "dungeons", "dungeon_runs", "farming_sessions", "farming_loot",
    "farming_expenses", "market_items", "market_prices", "transactions", "daily_tasks", "task_progress", "notifications",
    "overlay_profiles", "overlay_widgets",
];

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub format: String,
    pub app_version: String,
    pub schema_version: i64,
    pub exported_at: String,
    pub tables: BTreeMap<String, Vec<Map<String, Value>>>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct BackupPreview {
    pub format: String,
    pub app_version: String,
    pub schema_version: i64,
    pub exported_at: String,
    pub tables: Vec<TableCount>,
    pub warnings: Vec<String>,
    pub compatible: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct TableCount {
    pub table: String,
    pub incoming: i64,
    pub existing: i64,
}

fn columns(conn: &Connection, table: &str) -> AppResult<Vec<String>> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let cols = stmt.query_map([], |r| r.get::<_, String>(1))?.collect::<Result<Vec<_>, _>>()?;
    Ok(cols)
}

fn to_json(v: ValueRef) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::from(i),
        ValueRef::Real(f) => serde_json::Number::from_f64(f).map(Value::Number).unwrap_or(Value::Null),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(_) => Value::Null,
    }
}

fn to_sql(v: &Value) -> AppResult<SqlValue> {
    Ok(match v {
        Value::Null => SqlValue::Null,
        Value::Bool(b) => SqlValue::Integer(*b as i64),
        Value::Number(n) => match n.as_i64() {
            Some(i) => SqlValue::Integer(i),
            None => SqlValue::Real(n.as_f64().filter(|f| f.is_finite()).ok_or_else(|| AppError::Validation("Invalid number in file.".into()))?),
        },
        Value::String(s) if s.chars().count() <= crate::security::MAX_TEXT => SqlValue::Text(s.clone()),
        Value::String(_) => return Err(AppError::Validation("Text in the file is too long.".into())),
        _ => return Err(AppError::Validation("Nested values are not allowed in a backup table.".into())),
    })
}

pub fn export_all(conn: &Connection, app_version: &str) -> AppResult<BackupFile> {
    let mut tables = BTreeMap::new();
    for t in TABLES {
        let cols = columns(conn, t)?;
        let mut stmt = conn.prepare(&format!("SELECT * FROM {t}"))?;
        let rows = stmt
            .query_map([], |r| {
                let mut m = Map::new();
                for (i, c) in cols.iter().enumerate() {
                    m.insert(c.clone(), to_json(r.get_ref(i)?));
                }
                Ok(m)
            })?
            .collect::<Result<Vec<_>, _>>()?;
        tables.insert(t.to_string(), rows);
    }
    Ok(BackupFile {
        format: BACKUP_FORMAT.into(),
        app_version: app_version.into(),
        schema_version: schema_version(conn)?,
        exported_at: chrono::Utc::now().to_rfc3339(),
        tables,
    })
}

pub fn parse_backup(text: &str) -> AppResult<BackupFile> {
    let f: BackupFile = serde_json::from_str(text).map_err(|e| AppError::Validation(format!("Not an AS2 Tracker backup file: {e}")))?;
    if !super::legacy::format_ok(&f.format, BACKUP_FORMAT) {
        return Err(AppError::Validation(format!("Unsupported backup format '{}'.", f.format)));
    }
    Ok(f)
}

pub fn preview(conn: &Connection, f: &BackupFile) -> AppResult<BackupPreview> {
    let mut warnings = Vec::new();
    let mut tables = Vec::new();
    let compatible = f.schema_version == latest_version();
    if f.schema_version > latest_version() {
        warnings.push("This file comes from a newer version of AS2 Tracker and cannot be imported.".into());
    } else if f.schema_version < latest_version() {
        warnings.push(format!("This file uses schema version {}. Only files from schema version {} can be imported; open it in the matching app version, or restore a database backup instead.", f.schema_version, latest_version()));
    }
    for name in f.tables.keys() {
        if !TABLES.contains(&name.as_str()) {
            warnings.push(format!("Unknown table '{name}' will be ignored."));
        }
    }
    for t in TABLES {
        let existing: i64 = conn.query_row(&format!("SELECT count(*) FROM {t}"), [], |r| r.get(0))?;
        let incoming = f.tables.get(*t).map(|r| r.len() as i64).unwrap_or(0);
        tables.push(TableCount { table: t.to_string(), incoming, existing });
    }
    Ok(BackupPreview {
        format: f.format.clone(),
        app_version: f.app_version.clone(),
        schema_version: f.schema_version,
        exported_at: f.exported_at.clone(),
        tables,
        warnings,
        compatible,
    })
}

/// Replaces every table with the file's contents, atomically. Foreign keys
/// are checked at commit; any violation rolls the whole import back.
pub fn import_replace(conn: &mut Connection, f: &BackupFile) -> AppResult<i64> {
    if f.schema_version != latest_version() {
        return Err(AppError::Validation("This backup's schema version does not match this app version.".into()));
    }
    let tx = conn.transaction()?;
    tx.execute_batch("PRAGMA defer_foreign_keys = ON;")?;
    for t in TABLES.iter().rev() {
        tx.execute(&format!("DELETE FROM {t}"), [])?;
    }
    let mut total = 0;
    for t in TABLES {
        let Some(rows) = f.tables.get(*t) else { continue };
        let cols = columns(&tx, t)?;
        for row in rows {
            for k in row.keys() {
                if !cols.contains(k) {
                    return Err(AppError::Validation(format!("Unknown column '{k}' in table '{t}'.")));
                }
            }
            let names: Vec<&String> = row.keys().collect();
            if names.is_empty() {
                continue;
            }
            let marks: Vec<String> = (1..=names.len()).map(|i| format!("?{i}")).collect();
            let sql = format!(
                "INSERT INTO {t} ({}) VALUES ({})",
                names.iter().map(|n| format!("\"{n}\"")).collect::<Vec<_>>().join(", "),
                marks.join(", ")
            );
            let vals = row.values().map(to_sql).collect::<AppResult<Vec<_>>>()?;
            tx.execute(&sql, params_from_iter(vals))?;
            total += 1;
        }
    }
    tx.commit().map_err(|e| AppError::Validation(format!("The file's data is inconsistent and was not imported ({e}).")))?;
    Ok(total)
}

// ---- Character and build files -------------------------------------------------

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildFile {
    pub format: String,
    pub build: Build,
    pub items: Vec<BuildItem>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestWithObjectives {
    pub quest: Quest,
    pub objectives: Vec<QuestObjective>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterFile {
    pub format: String,
    pub character: Character,
    pub stats: Vec<CharacterStat>,
    pub builds: Vec<BuildFile>,
    pub quests: Vec<QuestWithObjectives>,
}

pub fn export_build(conn: &Connection, id: i64) -> AppResult<BuildFile> {
    Ok(BuildFile {
        format: BUILD_FORMAT.into(),
        build: Build::get(conn, id)?,
        items: BuildItem::list(conn, &ListFilter { parent_id: Some(id), ..Default::default() })?,
    })
}

/// Saves a build file as a new build (new ids) for `character_id`.
pub fn import_build(conn: &Connection, mut f: BuildFile, character_id: Option<i64>) -> AppResult<i64> {
    if !super::legacy::format_ok(&f.format, BUILD_FORMAT) {
        return Err(AppError::Validation("Not an AS2 Tracker build file.".into()));
    }
    f.build.id = None;
    f.build.character_id = character_id;
    f.build.is_active = false;
    f.build.source = "import".into();
    let id = f.build.save(conn)?.id.unwrap_or(0);
    for mut it in f.items {
        it.id = None;
        it.build_id = id;
        it.source = "import".into();
        it.save(conn)?;
    }
    Ok(id)
}

pub fn export_character(conn: &Connection, id: i64) -> AppResult<CharacterFile> {
    let by_char = ListFilter { character_id: Some(id), ..Default::default() };
    let builds = Build::list(conn, &by_char)?.into_iter().filter_map(|b| b.id).map(|b| export_build(conn, b)).collect::<AppResult<Vec<_>>>()?;
    let quests = Quest::list(conn, &by_char)?
        .into_iter()
        .map(|q| {
            let objectives = QuestObjective::list(conn, &ListFilter { parent_id: q.id, ..Default::default() })?;
            Ok(QuestWithObjectives { quest: q, objectives })
        })
        .collect::<AppResult<Vec<_>>>()?;
    Ok(CharacterFile {
        format: CHARACTER_FORMAT.into(),
        character: Character::get(conn, id)?,
        stats: CharacterStat::list(conn, &ListFilter { parent_id: Some(id), ..Default::default() })?,
        builds,
        quests,
    })
}

/// Imports a character file as a new character, inside one transaction.
pub fn import_character(conn: &mut Connection, mut f: CharacterFile) -> AppResult<i64> {
    if !super::legacy::format_ok(&f.format, CHARACTER_FORMAT) {
        return Err(AppError::Validation("Not an AS2 Tracker character file.".into()));
    }
    let tx = conn.transaction()?;
    f.character.id = None;
    f.character.source = "import".into();
    let cid = f.character.save(&tx)?.id.unwrap_or(0);
    for mut s in f.stats {
        s.id = None;
        s.character_id = cid;
        s.save(&tx)?;
    }
    for b in f.builds {
        import_build(&tx, b, Some(cid))?;
    }
    for mut q in f.quests {
        q.quest.id = None;
        q.quest.character_id = Some(cid);
        q.quest.prerequisite_id = None; // ids from another database are meaningless here
        let qid = q.quest.save(&tx)?.id.unwrap_or(0);
        for mut o in q.objectives {
            o.id = None;
            o.quest_id = qid;
            o.marker_id = None;
            o.save(&tx)?;
        }
    }
    tx.commit()?;
    Ok(cid)
}

/// CSV with columns item,price,recorded_at[,notes]. Creates missing items.
pub fn import_market_csv(conn: &mut Connection, text: &str) -> AppResult<(i64, Vec<String>)> {
    let mut rdr = csv::ReaderBuilder::new().trim(csv::Trim::All).from_reader(text.as_bytes());
    let headers = rdr.headers()?.clone();
    let idx = |name: &str| headers.iter().position(|h| h.eq_ignore_ascii_case(name));
    let (Some(ii), Some(pi), Some(ti)) = (idx("item"), idx("price"), idx("recorded_at")) else {
        return Err(AppError::Validation("The CSV needs the columns item, price, recorded_at (and optionally notes).".into()));
    };
    let ni = idx("notes");
    let tx = conn.transaction()?;
    let mut ok = 0;
    let mut errors = Vec::new();
    for (i, rec) in rdr.records().enumerate() {
        let line = i + 2;
        let rec = match rec {
            Ok(r) => r,
            Err(e) => {
                errors.push(format!("Row {line}: {e}"));
                continue;
            }
        };
        let name = rec.get(ii).unwrap_or("").to_string();
        let price: i64 = match rec.get(pi).unwrap_or("").replace(',', "").parse() {
            Ok(p) => p,
            Err(_) => {
                errors.push(format!("Row {line}: price is not a whole number"));
                continue;
            }
        };
        let at = rec.get(ti).unwrap_or("").to_string();
        let item_id = match MarketItem::list(&tx, &ListFilter::default())?.into_iter().find(|m| m.name.eq_ignore_ascii_case(&name)) {
            Some(m) => m.id.unwrap_or(0),
            None => match (MarketItem { id: None, name: name.clone(), category: String::new(), watch: true, quantity_held: 0, fee_percent: 0.0, notes: String::new(), source: "import".into(), created_at: None, updated_at: None }).save(&tx) {
                Ok(m) => m.id.unwrap_or(0),
                Err(e) => {
                    errors.push(format!("Row {line}: {e}"));
                    continue;
                }
            },
        };
        let p = MarketPrice { id: None, item_id, price, recorded_at: at, notes: ni.and_then(|n| rec.get(n)).unwrap_or("").to_string(), source: "import".into(), created_at: None, updated_at: None };
        match p.save(&tx) {
            Ok(_) => ok += 1,
            Err(e) => errors.push(format!("Row {line}: {e}")),
        }
    }
    tx.commit()?;
    Ok((ok, errors))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Db;

    fn seed(c: &Connection) -> i64 {
        let ch = Character {
            id: None, name: "Aria".into(), region: "Global".into(), server: "Siel".into(), class_name: "Cleric".into(), level: 30,
            faction: "".into(), gear_score: Some(1200), kina: 5000, color: "#5B9DFF".into(), profile_url: None, notes: "".into(),
            archived: false, sort_order: 0, source: "manual".into(), created_at: None, updated_at: None,
        }
        .save(c)
        .unwrap();
        let b = Build { id: None, character_id: ch.id, name: "PvE".into(), class_name: "Cleric".into(), skills: "".into(), notes: "".into(), is_active: true, source: "manual".into(), created_at: None, updated_at: None }.save(c).unwrap();
        BuildItem { id: None, build_id: b.id.unwrap(), slot: "Weapon".into(), item_name: "Mace".into(), enhancement: 5, stats: "Attack: 100".into(), planned: false, notes: "".into(), source: "manual".into(), created_at: None, updated_at: None }.save(c).unwrap();
        ch.id.unwrap()
    }

    #[test]
    fn full_export_import_round_trip() {
        let db = Db::memory().unwrap();
        seed(&db.conn());
        let file = export_all(&db.conn(), "test").unwrap();
        let text = serde_json::to_string(&file).unwrap();
        let other = Db::memory().unwrap();
        let parsed = parse_backup(&text).unwrap();
        let p = preview(&other.conn(), &parsed).unwrap();
        assert!(p.compatible);
        assert_eq!(p.tables.iter().find(|t| t.table == "characters").unwrap().incoming, 1);
        import_replace(&mut other.conn(), &parsed).unwrap();
        let again = export_all(&other.conn(), "test").unwrap();
        assert_eq!(again.tables, file.tables);
    }

    #[test]
    fn bad_backups_are_rejected_without_changes() {
        let db = Db::memory().unwrap();
        seed(&db.conn());
        assert!(parse_backup("{}").is_err());
        assert!(parse_backup(r#"{"format":"x","appVersion":"","schemaVersion":2,"exportedAt":"","tables":{}}"#).is_err());
        let mut f = export_all(&db.conn(), "t").unwrap();
        // A build item pointing at a build that does not exist.
        f.tables.get_mut("build_items").unwrap()[0].insert("build_id".into(), Value::from(999));
        assert!(import_replace(&mut db.conn(), &f).is_err());
        let n: i64 = db.conn().query_row("SELECT count(*) FROM characters", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1, "failed import leaves existing data untouched");
        let mut g = export_all(&db.conn(), "t").unwrap();
        g.tables.get_mut("characters").unwrap()[0].insert("evil\"; DROP TABLE x; --".into(), Value::from(1));
        assert!(import_replace(&mut db.conn(), &g).is_err());
        let mut h = export_all(&db.conn(), "t").unwrap();
        h.schema_version = 99;
        assert!(import_replace(&mut db.conn(), &h).is_err());
    }

    #[test]
    fn character_file_round_trip_creates_a_copy() {
        let db = Db::memory().unwrap();
        let id = seed(&db.conn());
        let file = export_character(&db.conn(), id).unwrap();
        let json = serde_json::to_string(&file).unwrap();
        let back: CharacterFile = serde_json::from_str(&json).unwrap();
        let new_id = import_character(&mut db.conn(), back).unwrap();
        assert_ne!(new_id, id);
        let builds = Build::list(&db.conn(), &ListFilter { character_id: Some(new_id), ..Default::default() }).unwrap();
        assert_eq!(builds.len(), 1);
        let items = BuildItem::list(&db.conn(), &ListFilter { parent_id: builds[0].id, ..Default::default() }).unwrap();
        assert_eq!(items[0].item_name, "Mace");
    }

    #[test]
    fn market_csv_import() {
        let db = Db::memory().unwrap();
        let csv = "item,price,recorded_at,notes\nSample Ore,1200,2026-12-01T10:00:00Z,\nsample ore,1,300,2026-12-02T10:00:00Z,\nBad,abc,2026-12-02T10:00:00Z,\nSample Ore,1300,not-a-date,\n";
        let (ok, errors) = import_market_csv(&mut db.conn(), csv).unwrap();
        assert_eq!(ok, 1);
        assert_eq!(errors.len(), 3, "{errors:?}");
        assert_eq!(MarketItem::list(&db.conn(), &ListFilter::default()).unwrap().len(), 1, "rejected rows create no items");
    }

    #[test]
    fn market_fixture_imports_cleanly() {
        let db = Db::memory().unwrap();
        let (ok, errors) = import_market_csv(&mut db.conn(), include_str!("../../../fixtures/market-prices.csv")).unwrap();
        assert_eq!((ok, errors.len()), (3, 0), "{errors:?}");
        assert_eq!(MarketItem::list(&db.conn(), &ListFilter::default()).unwrap().len(), 2);
    }
}
