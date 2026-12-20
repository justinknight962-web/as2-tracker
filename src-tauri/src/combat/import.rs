//! Combat log import in the documented AS2 Tracker formats (docs/API.md).
//! These are this app's own formats, not a game log format: the game does not
//! write combat logs (see DATA_SOURCES.md).

use super::engine::{CombatEvent, Encounter, EventKind, StatsOptions};
use super::store::{parse_actor_kind, parse_kind};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::path::Path;
use ts_rs::TS;

pub const JSON_FORMAT: &str = "as2-tracker.combat.v1";
const MAX_ENCOUNTERS: usize = 500;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CombatFile {
    pub format: String,
    pub encounters: Vec<CombatFileEncounter>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CombatFileEncounter {
    pub name: String,
    pub started_at: Option<String>,
    pub boss: String,
    pub dungeon: String,
    pub zone: String,
    pub tags: String,
    pub notes: String,
    pub events: Vec<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
struct CsvRow {
    event_id: Option<String>,
    t_ms: Option<String>,
    source_id: Option<String>,
    source_name: Option<String>,
    source_kind: Option<String>,
    target_id: Option<String>,
    target_name: Option<String>,
    skill_id: Option<String>,
    skill_name: Option<String>,
    kind: Option<String>,
    amount: Option<String>,
    overheal: Option<String>,
    crit: Option<String>,
}

pub const CSV_HEADER: &str = "event_id,t_ms,source_id,source_name,source_kind,target_id,target_name,skill_id,skill_name,kind,amount,overheal,crit";

/// A parsed encounter ready to preview or save.
pub struct ParsedEncounter {
    pub meta: CombatFileEncounter,
    pub encounter: Encounter,
    pub parse_errors: Vec<String>,
    pub parse_rejected: u64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct ImportEncounterPreview {
    pub name: String,
    pub events: u64,
    pub rejected: u64,
    pub duplicates: u64,
    pub actors: u32,
    pub duration_ms: i64,
    pub total_damage: f64,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub format: String,
    pub file_name: String,
    pub encounters: Vec<ImportEncounterPreview>,
    pub total_events: u64,
    pub total_rejected: u64,
}

fn opt(s: Option<String>) -> Option<String> {
    s.map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

fn parse_bool(s: &str) -> Option<bool> {
    match s.trim().to_ascii_lowercase().as_str() {
        "" | "0" | "false" | "no" | "n" => Some(false),
        "1" | "true" | "yes" | "y" => Some(true),
        _ => None,
    }
}

fn csv_row_to_event(r: CsvRow) -> Result<CombatEvent, String> {
    let t_ms: i64 = r.t_ms.as_deref().map(str::trim).unwrap_or("").parse().map_err(|_| "t_ms is missing or not a whole number".to_string())?;
    let kind = parse_kind(r.kind.as_deref().unwrap_or("damage")).ok_or_else(|| format!("unknown kind '{}'", r.kind.clone().unwrap_or_default()))?;
    let num = |v: Option<String>, name: &str| -> Result<f64, String> {
        match opt(v) {
            None => Ok(0.0),
            Some(s) => s.parse::<f64>().map_err(|_| format!("{name} '{s}' is not a number")),
        }
    };
    Ok(CombatEvent {
        event_id: opt(r.event_id),
        t_ms,
        source_id: opt(r.source_id).unwrap_or_default(),
        source_name: opt(r.source_name),
        source_kind: parse_actor_kind(r.source_kind.as_deref().unwrap_or("")),
        target_id: opt(r.target_id).unwrap_or_default(),
        target_name: opt(r.target_name),
        skill_id: opt(r.skill_id).unwrap_or_default(),
        skill_name: opt(r.skill_name),
        kind,
        amount: if kind == EventKind::Death { 0.0 } else { num(r.amount, "amount")? },
        overheal: num(r.overheal, "overheal")?,
        crit: parse_bool(r.crit.as_deref().unwrap_or("")).ok_or("crit must be true/false")?,
    })
}

fn note(errors: &mut Vec<String>, msg: String) {
    if errors.len() < 20 {
        errors.push(msg);
    }
}

pub fn parse_csv(text: &str, name: &str) -> AppResult<Vec<ParsedEncounter>> {
    let mut rdr = csv::ReaderBuilder::new().trim(csv::Trim::All).flexible(false).from_reader(text.as_bytes());
    let headers = rdr.headers()?.clone();
    for required in ["t_ms", "kind", "amount"] {
        if !headers.iter().any(|h| h == required) {
            return Err(AppError::Validation(format!("The CSV header must include '{required}'. Expected columns: {CSV_HEADER}")));
        }
    }
    let mut enc = Encounter::new();
    let mut errors = Vec::new();
    let mut rejected = 0u64;
    let mut events = Vec::new();
    for (i, rec) in rdr.deserialize::<CsvRow>().enumerate() {
        let line = i + 2;
        match rec.map_err(|e| e.to_string()).and_then(csv_row_to_event) {
            Ok(e) => events.push(e),
            Err(why) => {
                rejected += 1;
                note(&mut errors, format!("Row {line}: {why}"));
            }
        }
    }
    enc.ingest_many(events);
    for r in &enc.rejected_reasons {
        note(&mut errors, r.clone());
    }
    Ok(vec![ParsedEncounter {
        meta: CombatFileEncounter { name: name.to_string(), ..Default::default() },
        encounter: enc,
        parse_errors: errors,
        parse_rejected: rejected,
    }])
}

pub fn parse_json(text: &str) -> AppResult<Vec<ParsedEncounter>> {
    let file: CombatFile = serde_json::from_str(text).map_err(|e| AppError::Validation(format!("This is not a valid AS2 Tracker combat file: {e}")))?;
    if !crate::services::legacy::format_ok(&file.format, JSON_FORMAT) {
        return Err(AppError::Validation(format!("Unsupported format '{}'. Expected '{JSON_FORMAT}'.", file.format)));
    }
    if file.encounters.len() > MAX_ENCOUNTERS {
        return Err(AppError::Validation(format!("Too many encounters in one file ({MAX_ENCOUNTERS} max).")));
    }
    let mut out = Vec::new();
    for mut fe in file.encounters {
        let mut errors = Vec::new();
        let mut rejected = 0u64;
        let mut events = Vec::with_capacity(fe.events.len());
        for (i, v) in std::mem::take(&mut fe.events).into_iter().enumerate() {
            match serde_json::from_value::<CombatEvent>(v) {
                Ok(e) => events.push(e),
                Err(err) => {
                    rejected += 1;
                    note(&mut errors, format!("Event {}: {err}", i + 1));
                }
            }
        }
        let mut enc = Encounter::new();
        enc.ingest_many(events);
        for r in &enc.rejected_reasons {
            note(&mut errors, r.clone());
        }
        out.push(ParsedEncounter { meta: fe, encounter: enc, parse_errors: errors, parse_rejected: rejected });
    }
    Ok(out)
}

pub fn parse_file(path: &Path) -> AppResult<(String, Vec<ParsedEncounter>)> {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    let bytes = std::fs::read(path)?;
    let text = String::from_utf8(bytes).map_err(|_| AppError::Validation("The file is not UTF-8 text.".into()))?;
    let text = text.trim_start_matches('\u{feff}');
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("Imported encounter").to_string();
    match ext.as_str() {
        "json" => Ok(("json".into(), parse_json(text)?)),
        "csv" => Ok(("csv".into(), parse_csv(text, &stem)?)),
        _ => Err(AppError::Validation("Choose a .json or .csv file.".into())),
    }
}

pub fn preview(format: &str, file_name: &str, parsed: &[ParsedEncounter]) -> ImportPreview {
    let o = StatsOptions { timeline: false, ..Default::default() };
    let encounters: Vec<ImportEncounterPreview> = parsed
        .iter()
        .map(|p| {
            let s = p.encounter.summary(&o);
            ImportEncounterPreview {
                name: if p.meta.name.is_empty() { "Imported encounter".into() } else { p.meta.name.clone() },
                events: s.event_count,
                rejected: p.parse_rejected + p.encounter.rejected,
                duplicates: p.encounter.duplicates,
                actors: s.actors.len() as u32,
                duration_ms: s.duration_ms,
                total_damage: s.total_damage,
                errors: p.parse_errors.clone(),
            }
        })
        .collect();
    ImportPreview {
        format: format.into(),
        file_name: file_name.into(),
        total_events: encounters.iter().map(|e| e.events).sum(),
        total_rejected: encounters.iter().map(|e| e.rejected).sum(),
        encounters,
    }
}

/// Serialises encounters to the JSON import format (round-trips with parse_json).
pub fn to_json(items: &[(crate::database::entities::Encounter, Encounter)]) -> AppResult<String> {
    let file = CombatFile {
        format: JSON_FORMAT.into(),
        encounters: items
            .iter()
            .map(|(row, enc)| CombatFileEncounter {
                name: row.name.clone(),
                started_at: Some(row.started_at.clone()),
                boss: row.boss.clone(),
                dungeon: row.dungeon.clone(),
                zone: row.zone.clone(),
                tags: row.tags.clone(),
                notes: row.notes.clone(),
                events: enc.events().iter().map(|e| serde_json::to_value(e).unwrap_or_default()).collect(),
            })
            .collect(),
    };
    Ok(serde_json::to_string_pretty(&file)?)
}

pub fn to_csv(enc: &Encounter) -> AppResult<String> {
    let mut w = csv::Writer::from_writer(Vec::new());
    w.write_record(CSV_HEADER.split(','))?;
    for e in enc.events() {
        w.write_record([
            e.event_id.clone().unwrap_or_default(),
            e.t_ms.to_string(),
            e.source_id.clone(),
            e.source_name.clone().unwrap_or_default(),
            super::store::actor_kind_str(e.source_kind).to_string(),
            e.target_id.clone(),
            e.target_name.clone().unwrap_or_default(),
            e.skill_id.clone(),
            e.skill_name.clone().unwrap_or_default(),
            match e.kind { EventKind::Damage => "damage", EventKind::Heal => "heal", EventKind::Death => "death" }.to_string(),
            e.amount.to_string(),
            e.overheal.to_string(),
            e.crit.to_string(),
        ])?;
    }
    let bytes = w.into_inner().map_err(|e| AppError::Validation(e.to_string()))?;
    String::from_utf8(bytes).map_err(|e| AppError::Validation(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const CSV: &str = "event_id,t_ms,source_id,source_name,source_kind,target_id,target_name,skill_id,skill_name,kind,amount,overheal,crit
e1,0,p1,Aria,player,b1,Boss,s1,Slash,damage,100,0,false
e2,1000,p1,Aria,player,b1,Boss,s1,Slash,damage,150,0,true
e2,1000,p1,Aria,player,b1,Boss,s1,Slash,damage,150,0,true
e3,500,p2,,player,b1,Boss,s2,,damage,50,,
e4,abc,p2,,player,b1,Boss,s2,,damage,50,,
e5,1500,p2,,player,b1,Boss,s2,,damage,-10,,
e6,1700,p2,,player,p1,Aria,h1,Mend,heal,80,20,no
";

    #[test]
    fn csv_import_counts_good_bad_and_duplicate_rows() {
        let parsed = parse_csv(CSV, "fight").unwrap();
        let p = preview("csv", "fight.csv", &parsed);
        let e = &p.encounters[0];
        assert_eq!(e.events, 4);
        assert_eq!(e.duplicates, 1);
        assert_eq!(e.rejected, 2, "bad time + negative amount");
        assert_eq!(e.actors, 2);
        assert_eq!(e.total_damage, 300.0);
        assert!(e.errors.iter().any(|m| m.contains("Row 6")));
    }

    /// The sample files in /fixtures are documented for users, so they must import cleanly.
    #[test]
    fn fixture_files_parse_without_errors() {
        let json = parse_json(include_str!("../../../fixtures/combat-sample.json")).unwrap();
        let csv = parse_csv(include_str!("../../../fixtures/combat-sample.csv"), "sample").unwrap();
        let pj = preview("json", "combat-sample.json", &json);
        let pc = preview("csv", "combat-sample.csv", &csv);
        assert_eq!(pj.total_rejected + pc.total_rejected, 0);
        assert!(pj.encounters[0].errors.is_empty() && pc.encounters[0].errors.is_empty());
        assert_eq!(pj.encounters[0].total_damage, 5900.0);
        assert_eq!(pc.encounters[0].total_damage, 5900.0);
        assert_eq!(pj.encounters[0].events, 6);
        assert_eq!(pc.encounters[0].events, 5);
    }

    /// Files exported before the app was renamed from "AION Nexus" still import.
    #[test]
    fn files_from_the_old_app_name_are_accepted() {
        let sample = include_str!("../../../fixtures/combat-sample.json");
        assert!(sample.contains(JSON_FORMAT));
        let old = sample.replace(JSON_FORMAT, "aion-nexus.combat.v1");
        let p = preview("json", "old.json", &parse_json(&old).unwrap());
        assert_eq!(p.encounters[0].total_damage, 5900.0);
        assert!(parse_json(&sample.replace(JSON_FORMAT, "other-app.combat.v1")).is_err());
    }

    #[test]
    fn csv_without_required_columns_is_refused() {
        assert!(parse_csv("a,b,c\n1,2,3\n", "x").is_err());
        assert!(parse_csv("", "x").is_err());
    }

    #[test]
    fn json_round_trip() {
        let parsed = parse_csv(CSV, "fight").unwrap();
        let row = crate::database::entities::Encounter {
            id: Some(1), name: "Fight".into(), character_id: None, build_id: None, started_at: "2026-12-01T00:00:00+00:00".into(),
            ended_at: "2026-12-01T00:00:02+00:00".into(), duration_ms: 1700, total_damage: 300.0, total_healing: 80.0,
            personal_dps: 0.0, party_dps: 0.0, peak_dps: 0.0, crit_rate: 0.0, event_count: 4, boss: "Boss".into(),
            dungeon: "".into(), zone: "".into(), tags: "".into(), notes: "".into(), favourite: false, provider: "import-csv".into(),
            confidence: "low".into(), created_at: None, updated_at: None,
        };
        let json = to_json(&[(row, parsed[0].encounter.clone())]).unwrap();
        let back = parse_json(&json).unwrap();
        assert_eq!(back[0].encounter.events(), parsed[0].encounter.events());
        assert_eq!(back[0].meta.boss, "Boss");
        let csv = to_csv(&parsed[0].encounter).unwrap();
        let again = parse_csv(&csv, "again").unwrap();
        assert_eq!(again[0].encounter.events(), parsed[0].encounter.events());
    }

    #[test]
    fn corrupted_json_is_rejected() {
        assert!(parse_json("{not json").is_err());
        assert!(parse_json(r#"{"format":"other","encounters":[]}"#).is_err());
        let partly_bad = r#"{"format":"as2-tracker.combat.v1","encounters":[{"name":"x","events":[{"tMs":1,"kind":"damage","amount":5},{"tMs":"x"},{"kind":"explode","tMs":3}]}]}"#;
        let p = parse_json(partly_bad).unwrap();
        assert_eq!(p[0].encounter.events().len(), 1);
        assert_eq!(p[0].parse_rejected, 2);
    }
}
