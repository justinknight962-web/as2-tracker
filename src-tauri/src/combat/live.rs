//! The live meter: one current encounter fed by the demo provider (the only
//! live-style source available), with a bounded inbox, idle auto-end and
//! automatic saving.

use super::engine::{CombatEvent, Confidence, Encounter, EncounterState, EncounterSummary, StatsOptions};
use super::store::{self, EncounterMeta};
use crate::providers::demo::{DemoGenerator, PERSONAL_ID};
use crate::services::settings::AppSettings;
use serde::Serialize;
use std::collections::VecDeque;
use ts_rs::TS;

/// Most events waiting to be processed. Beyond this, events are dropped and
/// counted (shown in the UI), never silently lost.
pub const INBOX_CAP: usize = 50_000;

pub struct LiveCombat {
    pub enc: Encounter,
    pub name: String,
    pub provider: String,
    pub confidence: Confidence,
    pub demo: Option<DemoGenerator>,
    pub inbox: VecDeque<CombatEvent>,
    pub dropped: u64,
    pub last_saved_id: Option<i64>,
    pub last_event_at: Option<String>,
    pub character_id: Option<i64>,
    pub version: u64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct LiveSnapshot {
    pub name: String,
    pub provider: String,
    pub confidence: Confidence,
    pub demo_running: bool,
    /// Live game data is never available in this build.
    pub live_game_available: bool,
    pub dropped: u64,
    pub last_saved_id: Option<i64>,
    pub summary: EncounterSummary,
    pub version: u64,
}

impl Default for LiveCombat {
    fn default() -> Self {
        LiveCombat {
            enc: Encounter::new(),
            name: String::new(),
            provider: "manual".into(),
            confidence: Confidence::Low,
            demo: None,
            inbox: VecDeque::new(),
            dropped: 0,
            last_saved_id: None,
            last_event_at: None,
            character_id: None,
            version: 0,
        }
    }
}

pub fn stats_options(s: &AppSettings, now_ms: Option<i64>, personal: Option<String>) -> StatsOptions {
    StatsOptions {
        rolling_window_ms: s.combat.rolling_window_s * 1000,
        peak_window_ms: s.combat.peak_window_s * 1000,
        active_gap_ms: s.combat.active_gap_s * 1000,
        personal_id: personal,
        now_ms,
        timeline: false,
    }
}

impl LiveCombat {
    pub fn push(&mut self, e: CombatEvent) {
        if self.inbox.len() >= INBOX_CAP {
            self.dropped += 1;
        } else {
            self.inbox.push_back(e);
        }
    }

    pub fn personal(&self) -> Option<String> {
        if self.demo.is_some() || self.provider == "demo" {
            Some(PERSONAL_ID.to_string())
        } else {
            None
        }
    }

    pub fn set_demo(&mut self, on: bool, now_ms: i64) {
        if on && self.demo.is_none() {
            self.demo = Some(DemoGenerator::new(now_ms as u64 ^ 0x5eed, now_ms));
            if self.enc.is_empty() {
                self.new_encounter("demo");
            }
        } else if !on {
            self.demo = None;
        }
        self.version += 1;
    }

    pub fn new_encounter(&mut self, provider: &str) {
        self.enc = Encounter::new();
        self.provider = provider.into();
        self.confidence = if provider == "demo" { Confidence::Simulated } else { Confidence::Low };
        self.name = if provider == "demo" { "Demo: Training Construct".into() } else { String::new() };
        self.version += 1;
    }

    /// Generates and processes pending events. Returns true when the
    /// encounter ended on its own (idle timeout).
    pub fn tick(&mut self, now_ms: i64, s: &AppSettings) -> bool {
        if let Some(g) = self.demo.as_mut() {
            let evs = g.tick(now_ms);
            for e in evs {
                self.push(e);
            }
        }
        let mut changed = false;
        while let Some(e) = self.inbox.pop_front() {
            // An ended encounter that was not saved yet keeps its data: new
            // events are counted as ignored until it is saved or reset.
            self.enc.ingest(e);
            changed = true;
        }
        if changed {
            self.last_event_at = Some(chrono::Utc::now().to_rfc3339());
            self.version += 1;
        }
        let ended = self.enc.check_idle(now_ms, s.combat.idle_timeout_s * 1000);
        if ended {
            self.version += 1;
        }
        ended
    }

    pub fn snapshot(&self, now_ms: i64, s: &AppSettings) -> LiveSnapshot {
        let now = if self.enc.state() == EncounterState::Ended { None } else { Some(now_ms) };
        let summary = self.enc.summary(&stats_options(s, now, self.personal()));
        LiveSnapshot {
            name: self.name.clone(),
            provider: self.provider.clone(),
            confidence: self.confidence,
            demo_running: self.demo.is_some(),
            live_game_available: false,
            dropped: self.dropped,
            last_saved_id: self.last_saved_id,
            summary,
            version: self.version,
        }
    }

    /// Saves the current encounter (if it has events) and starts a fresh one.
    pub fn save_current(&mut self, conn: &mut rusqlite::Connection, s: &AppSettings) -> crate::error::AppResult<Option<i64>> {
        if self.enc.is_empty() {
            return Ok(None);
        }
        let meta = EncounterMeta {
            name: self.name.clone(),
            character_id: self.character_id,
            provider: self.provider.clone(),
            boss: if self.provider == "demo" { "Training Construct (demo)".into() } else { String::new() },
            tags: if self.provider == "demo" { "demo".into() } else { String::new() },
            ..Default::default()
        };
        let id = store::save(conn, &self.enc, &meta, self.confidence, &stats_options(s, None, self.personal()))?;
        self.last_saved_id = Some(id);
        let provider = self.provider.clone();
        self.new_encounter(&provider);
        Ok(Some(id))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Db;

    #[test]
    fn demo_runs_ends_and_saves() {
        let db = Db::memory().unwrap();
        let s = AppSettings::default();
        let mut live = LiveCombat::default();
        live.set_demo(true, 0);
        let mut saved = None;
        let mut t = 0;
        while t < 100_000 && saved.is_none() {
            t += 250;
            if live.tick(t, &s) && s.combat.auto_save {
                saved = live.save_current(&mut db.conn(), &s).unwrap();
            }
        }
        let id = saved.expect("the demo fight ended and was saved");
        let (row, enc) = store::load(&db.conn(), id).unwrap();
        assert_eq!(row.confidence, "simulated");
        assert_eq!(row.provider, "demo");
        assert!(row.name.starts_with("Demo"));
        assert!(!enc.is_empty());
        assert_eq!(live.enc.state(), EncounterState::Idle);
        let snap = live.snapshot(t, &s);
        assert!(!snap.live_game_available);
        assert!(snap.demo_running);
    }

    #[test]
    fn inbox_is_bounded() {
        let mut live = LiveCombat::default();
        let e = CombatEvent {
            event_id: None, t_ms: 1, source_id: "a".into(), source_name: None, source_kind: Default::default(), target_id: "b".into(),
            target_name: None, skill_id: "s".into(), skill_name: None, kind: super::super::engine::EventKind::Damage, amount: 1.0, overheal: 0.0, crit: false,
        };
        for _ in 0..(INBOX_CAP + 5) {
            live.push(e.clone());
        }
        assert_eq!(live.inbox.len(), INBOX_CAP);
        assert_eq!(live.dropped, 5);
    }
}
