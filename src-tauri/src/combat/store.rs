//! Saving encounters to SQLite and reading them back.

use super::engine::{CombatEvent, Confidence, Encounter, EncounterSummary, EventKind, ActorKind, StatsOptions};
use crate::database::entities::{Encounter as EncounterRow, Record};
use crate::error::{AppError, AppResult};
use chrono::{DateTime, Duration, TimeZone, Utc};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Timestamps above this are Unix epoch milliseconds; below it they are
/// relative to the start of the fight (typical for hand-made imports).
const EPOCH_2000_MS: i64 = 946_684_800_000;

#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct EncounterMeta {
    pub name: String,
    #[ts(optional = nullable)]
    pub character_id: Option<i64>,
    #[ts(optional = nullable)]
    pub build_id: Option<i64>,
    pub provider: String,
    pub boss: String,
    pub dungeon: String,
    pub zone: String,
    pub tags: String,
    pub notes: String,
    /// When event times are relative, the real start time (RFC 3339).
    #[ts(optional = nullable)]
    pub started_at: Option<String>,
}

fn kind_str(k: EventKind) -> &'static str {
    match k {
        EventKind::Damage => "damage",
        EventKind::Heal => "heal",
        EventKind::Death => "death",
    }
}

pub fn parse_kind(s: &str) -> Option<EventKind> {
    match s.trim().to_ascii_lowercase().as_str() {
        "damage" | "dmg" | "hit" => Some(EventKind::Damage),
        "heal" | "healing" => Some(EventKind::Heal),
        "death" | "died" | "kill" => Some(EventKind::Death),
        _ => None,
    }
}

pub fn actor_kind_str(k: ActorKind) -> &'static str {
    match k {
        ActorKind::Player => "player",
        ActorKind::Pet => "pet",
        ActorKind::Enemy => "enemy",
        ActorKind::Unknown => "unknown",
    }
}

pub fn parse_actor_kind(s: &str) -> ActorKind {
    match s.trim().to_ascii_lowercase().as_str() {
        "player" | "you" | "self" | "party" => ActorKind::Player,
        "pet" | "summon" => ActorKind::Pet,
        "enemy" | "npc" | "monster" | "boss" => ActorKind::Enemy,
        _ => ActorKind::Unknown,
    }
}

fn ms_to_utc(ms: i64) -> DateTime<Utc> {
    Utc.timestamp_millis_opt(ms).single().unwrap_or_else(Utc::now)
}

/// Writes the encounter and all its events in one transaction.
pub fn save(conn: &mut Connection, enc: &Encounter, meta: &EncounterMeta, confidence: Confidence, opts: &StatsOptions) -> AppResult<i64> {
    if enc.is_empty() {
        return Err(AppError::Validation("This encounter has no events to save.".into()));
    }
    let mut o = opts.clone();
    o.timeline = false;
    o.now_ms = None;
    let s = enc.summary(&o);
    let first = enc.first_ms().unwrap_or(0);
    let last = enc.last_ms().unwrap_or(0);
    let (started, ended) = if first >= EPOCH_2000_MS {
        (ms_to_utc(first), ms_to_utc(last))
    } else {
        let base = meta
            .started_at
            .as_deref()
            .and_then(|t| DateTime::parse_from_rfc3339(t).ok())
            .map(|t| t.with_timezone(&Utc))
            .unwrap_or_else(|| Utc::now() - Duration::milliseconds(last - first));
        (base, base + Duration::milliseconds(last - first))
    };
    let personal_dps = s.personal_id.as_ref().and_then(|p| s.actors.iter().find(|a| &a.id == p)).map(|a| a.dps).unwrap_or(0.0);
    let name = if meta.name.trim().is_empty() { format!("Encounter {}", started.format("%Y-%m-%d %H:%M")) } else { meta.name.trim().to_string() };
    let row = EncounterRow {
        id: None,
        name,
        character_id: meta.character_id,
        build_id: meta.build_id,
        started_at: started.to_rfc3339(),
        ended_at: ended.to_rfc3339(),
        duration_ms: s.duration_ms,
        total_damage: s.total_damage,
        total_healing: s.total_healing,
        personal_dps,
        party_dps: s.party_dps,
        peak_dps: s.party_peak_dps,
        crit_rate: s.crit_rate,
        event_count: s.event_count as i64,
        boss: meta.boss.clone(),
        dungeon: meta.dungeon.clone(),
        zone: meta.zone.clone(),
        tags: meta.tags.clone(),
        notes: meta.notes.clone(),
        favourite: false,
        provider: meta.provider.clone(),
        confidence: confidence.as_str().into(),
        created_at: None,
        updated_at: None,
    };
    let tx = conn.transaction()?;
    let id = row.save(&tx)?.id.expect("saved row has an id");
    {
        let mut stmt = tx.prepare(
            "INSERT OR IGNORE INTO combat_events (encounter_id, event_uid, t_ms, source_id, source_name, source_kind, target_id, target_name, skill_id, skill_name, kind, amount, overheal, crit)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        )?;
        for e in enc.events() {
            stmt.execute(params![
                id, e.dedupe_key(), e.t_ms, e.source_id, e.source_name, actor_kind_str(e.source_kind), e.target_id,
                e.target_name, e.skill_id, e.skill_name, kind_str(e.kind), e.amount, e.overheal, e.crit
            ])?;
        }
    }
    tx.commit()?;
    Ok(id)
}

fn row_to_event(r: &rusqlite::Row) -> rusqlite::Result<CombatEvent> {
    let uid: String = r.get("event_uid")?;
    let kind: String = r.get("kind")?;
    let sk: String = r.get("source_kind")?;
    Ok(CombatEvent {
        event_id: uid.strip_prefix("id:").map(str::to_string),
        t_ms: r.get("t_ms")?,
        source_id: r.get("source_id")?,
        source_name: r.get("source_name")?,
        source_kind: parse_actor_kind(&sk),
        target_id: r.get("target_id")?,
        target_name: r.get("target_name")?,
        skill_id: r.get("skill_id")?,
        skill_name: r.get("skill_name")?,
        kind: parse_kind(&kind).unwrap_or(EventKind::Damage),
        amount: r.get("amount")?,
        overheal: r.get("overheal")?,
        crit: r.get("crit")?,
    })
}

pub fn load(conn: &Connection, id: i64) -> AppResult<(EncounterRow, Encounter)> {
    let row = EncounterRow::get(conn, id)?;
    let mut stmt = conn.prepare("SELECT * FROM combat_events WHERE encounter_id = ?1 ORDER BY t_ms, id")?;
    let events = stmt.query_map([id], row_to_event)?.collect::<Result<Vec<_>, _>>()?;
    let mut enc = Encounter::new();
    enc.ingest_many(events);
    enc.end(enc.last_ms().unwrap_or(0));
    Ok((row, enc))
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct EncounterDetail {
    pub encounter: EncounterRow,
    pub summary: EncounterSummary,
}

pub fn detail(conn: &Connection, id: i64, opts: &StatsOptions) -> AppResult<EncounterDetail> {
    let (row, enc) = load(conn, id)?;
    let mut o = opts.clone();
    o.now_ms = None;
    o.timeline = true;
    Ok(EncounterDetail { encounter: row, summary: enc.summary(&o) })
}

pub fn events_page(conn: &Connection, id: i64, offset: i64, limit: i64) -> AppResult<Vec<CombatEvent>> {
    let mut stmt = conn.prepare("SELECT * FROM combat_events WHERE encounter_id = ?1 ORDER BY t_ms, id LIMIT ?2 OFFSET ?3")?;
    let rows = stmt.query_map(params![id, limit.clamp(1, 5000), offset.max(0)], row_to_event)?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

/// Deletes non-favourite encounters older than `days` (0 = keep forever).
pub fn apply_retention(conn: &Connection, days: u32, now: DateTime<Utc>) -> AppResult<usize> {
    if days == 0 {
        return Ok(0);
    }
    let cutoff = (now - Duration::days(days as i64)).to_rfc3339();
    Ok(conn.execute("DELETE FROM encounters WHERE favourite = 0 AND started_at < ?1", [cutoff])?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Db;

    fn ev(t: i64, src: &str, amount: f64) -> CombatEvent {
        CombatEvent {
            event_id: None, t_ms: t, source_id: src.into(), source_name: None, source_kind: ActorKind::Player,
            target_id: "t".into(), target_name: Some("Target".into()), skill_id: "s".into(), skill_name: None,
            kind: EventKind::Damage, amount, overheal: 0.0, crit: t % 2 == 0,
        }
    }

    #[test]
    fn save_and_reopen_gives_identical_stats() {
        let db = Db::memory().unwrap();
        let mut enc = Encounter::new();
        for i in 0..100 {
            enc.ingest(ev(1_766_000_000_000 + i * 250, if i % 2 == 0 { "a" } else { "b" }, 10.0 + i as f64));
        }
        let o = StatsOptions::default();
        let meta = EncounterMeta { name: "Test".into(), provider: "demo".into(), ..Default::default() };
        let id = save(&mut db.conn(), &enc, &meta, Confidence::Simulated, &o).unwrap();
        let d = detail(&db.conn(), id, &o).unwrap();
        let orig = enc.summary(&StatsOptions { timeline: true, ..o.clone() });
        assert_eq!(d.summary.event_count, 100);
        assert!((d.summary.party_dps - orig.party_dps).abs() < 1e-9);
        assert!((d.summary.party_peak_dps - orig.party_peak_dps).abs() < 1e-9);
        assert_eq!(d.encounter.confidence, "simulated");
        assert!((d.encounter.party_dps - orig.party_dps).abs() < 1e-9);
        assert_eq!(events_page(&db.conn(), id, 90, 50).unwrap().len(), 10);
    }

    #[test]
    fn relative_times_use_given_start() {
        let db = Db::memory().unwrap();
        let mut enc = Encounter::new();
        enc.ingest(ev(0, "a", 5.0));
        enc.ingest(ev(3_000, "a", 5.0));
        let meta = EncounterMeta { name: "".into(), provider: "import-json".into(), started_at: Some("2026-12-01T10:00:00Z".into()), ..Default::default() };
        let id = save(&mut db.conn(), &enc, &meta, Confidence::Low, &StatsOptions::default()).unwrap();
        let (row, _) = load(&db.conn(), id).unwrap();
        assert!(row.started_at.starts_with("2026-12-01T10:00:00"));
        assert!(row.ended_at.starts_with("2026-12-01T10:00:03"));
        assert!(row.name.starts_with("Encounter 2026-12-01"));
    }

    #[test]
    fn empty_encounter_is_not_saved_and_retention_keeps_favourites() {
        let db = Db::memory().unwrap();
        let meta = EncounterMeta { name: "x".into(), provider: "demo".into(), ..Default::default() };
        assert!(save(&mut db.conn(), &Encounter::new(), &meta, Confidence::Simulated, &StatsOptions::default()).is_err());
        let mut enc = Encounter::new();
        enc.ingest(ev(1_000_000_000_000, "a", 1.0)); // 2001
        let old = save(&mut db.conn(), &enc, &meta, Confidence::Simulated, &StatsOptions::default()).unwrap();
        let fav = save(&mut db.conn(), &enc, &meta, Confidence::Simulated, &StatsOptions::default()).unwrap();
        db.conn().execute("UPDATE encounters SET favourite = 1 WHERE id = ?1", [fav]).unwrap();
        assert_eq!(apply_retention(&db.conn(), 30, Utc::now()).unwrap(), 1);
        assert!(load(&db.conn(), old).is_err());
        assert!(load(&db.conn(), fav).is_ok());
        let n: i64 = db.conn().query_row("SELECT count(*) FROM combat_events", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1, "events of deleted encounters are removed too");
    }
}
