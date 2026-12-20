//! Notification centre: every alert is stored once (unique `dedupe_key`), so
//! the same reminder is never sent twice, and the history stays browsable.

use crate::database::entities::{Boss, BossObservation, Dungeon, DungeonRun, ListFilter, Record};
use crate::error::{AppError, AppResult};
use crate::services::{reset, settings::AppSettings};
use chrono::{DateTime, Duration, Utc};
use rusqlite::{params, Connection};
use serde::Serialize;
use ts_rs::TS;

pub const CATEGORIES: [&str; 8] = ["boss", "dailyReset", "weeklyReset", "farmingGoal", "collection", "dungeon", "update", "system"];

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct NotificationItem {
    pub id: i64,
    pub category: String,
    pub title: String,
    pub body: String,
    pub delivered: bool,
    pub read: bool,
    pub created_at: String,
}

#[derive(Debug, Clone)]
pub struct Pending {
    pub category: &'static str,
    pub title: String,
    pub body: String,
    pub key: String,
}

/// Stores the notification. Returns its id if it is new, None if it was a duplicate.
pub fn record(conn: &Connection, category: &str, title: &str, body: &str, key: &str) -> AppResult<Option<i64>> {
    if !CATEGORIES.contains(&category) {
        return Err(AppError::Validation("Unknown notification category.".into()));
    }
    if title.is_empty() || title.len() > 200 || body.len() > 1000 || key.is_empty() || key.len() > 300 {
        return Err(AppError::Validation("Notification text is empty or too long.".into()));
    }
    let n = conn.execute(
        "INSERT OR IGNORE INTO notifications (category, title, body, dedupe_key) VALUES (?1, ?2, ?3, ?4)",
        params![category, title, body, key],
    )?;
    Ok(if n == 1 { Some(conn.last_insert_rowid()) } else { None })
}

pub fn mark_delivered(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute("UPDATE notifications SET delivered = 1 WHERE id = ?1", [id])?;
    Ok(())
}

pub fn list(conn: &Connection, limit: i64) -> AppResult<Vec<NotificationItem>> {
    let mut stmt = conn.prepare("SELECT id, category, title, body, delivered, read, created_at FROM notifications WHERE cleared = 0 ORDER BY id DESC LIMIT ?1")?;
    let rows = stmt.query_map([limit.clamp(1, 1000)], |r| {
        Ok(NotificationItem { id: r.get(0)?, category: r.get(1)?, title: r.get(2)?, body: r.get(3)?, delivered: r.get(4)?, read: r.get(5)?, created_at: r.get(6)? })
    })?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

fn hhmm(t: DateTime<Utc>, s: &AppSettings) -> String {
    let tz = if s.display_time_zone == "system" { None } else { s.display_time_zone.parse::<chrono_tz::Tz>().ok() };
    match tz {
        Some(z) => t.with_timezone(&z).format("%H:%M").to_string(),
        None => t.with_timezone(&chrono::Local).format("%H:%M").to_string(),
    }
}

/// Next estimated spawn of a boss from the user's own observations:
/// last defeat (or last spawn) + respawn interval.
pub fn next_spawn(boss: &Boss, obs: &[BossObservation]) -> Option<DateTime<Utc>> {
    let mins = boss.respawn_minutes?;
    let last = obs
        .iter()
        .filter(|o| o.kind == "defeat")
        .filter_map(|o| DateTime::parse_from_rfc3339(&o.observed_at).ok())
        .max()?
        .with_timezone(&Utc);
    Some(last + Duration::minutes(mins))
}

/// Works out which reminders are due right now. Pure, so it is unit-tested.
pub fn due(conn: &Connection, now: DateTime<Utc>, s: &AppSettings) -> AppResult<Vec<Pending>> {
    let n = &s.notifications;
    let mut out = Vec::new();
    let lead = Duration::minutes(n.reset_lead_minutes);
    if n.daily_reset {
        let next = reset::next_daily(now, &s.reset)?;
        if now >= next - lead {
            out.push(Pending {
                category: "dailyReset",
                title: "Daily reset soon".into(),
                body: format!("Daily reset at {}{}.", hhmm(next, s), if s.reset.confirmed { "" } else { " (unconfirmed schedule)" }),
                key: format!("daily:{}", next.to_rfc3339()),
            });
        }
    }
    let next_week = reset::next_weekly(now, &s.reset)?;
    if n.weekly_reset && now >= next_week - lead {
        out.push(Pending {
            category: "weeklyReset",
            title: "Weekly reset soon".into(),
            body: format!("Weekly reset at {}{}.", hhmm(next_week, s), if s.reset.confirmed { "" } else { " (unconfirmed schedule)" }),
            key: format!("weekly:{}", next_week.to_rfc3339()),
        });
    }
    if n.bosses {
        let blead = Duration::minutes(n.boss_lead_minutes);
        for b in Boss::list(conn, &ListFilter::default())?.into_iter().filter(|b| b.notify) {
            let obs = BossObservation::list(conn, &ListFilter { parent_id: b.id, ..Default::default() })?;
            if let Some(at) = next_spawn(&b, &obs) {
                if now >= at - blead && now <= at + Duration::minutes(30) {
                    let label = if b.reliability == "official" { "Scheduled" } else { "Estimated" };
                    out.push(Pending {
                        category: "boss",
                        title: format!("{}: {} respawn", b.name, label.to_lowercase()),
                        body: format!("{label} respawn at {} (from your {} data).", hhmm(at, s), b.reliability),
                        key: format!("boss:{}:{}", b.id.unwrap_or(0), at.to_rfc3339()),
                    });
                }
            }
        }
    }
    if n.dungeons && now >= next_week - Duration::hours(12) {
        let week_start = reset::last_weekly(now, &s.reset)?.to_rfc3339();
        for d in Dungeon::list(conn, &ListFilter::default())? {
            let Some(limit) = d.weekly_limit else { continue };
            let runs = DungeonRun::list(conn, &ListFilter { parent_id: d.id, character_id: s.active_character_id, ..Default::default() })?;
            let done = runs.iter().filter(|r| r.run_at >= week_start && r.completed).count() as i64;
            if done < limit {
                out.push(Pending {
                    category: "dungeon",
                    title: format!("{}: {} run(s) left", d.name, limit - done),
                    body: format!("Weekly reset at {}.", hhmm(next_week, s)),
                    key: format!("dungeon:{}:{}:{}", d.id.unwrap_or(0), s.active_character_id.unwrap_or(0), next_week.to_rfc3339()),
                });
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Db;

    fn utc(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }

    #[test]
    fn duplicates_are_suppressed() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        assert!(record(&c, "system", "Hi", "", "k1").unwrap().is_some());
        assert!(record(&c, "system", "Hi again", "", "k1").unwrap().is_none());
        assert!(record(&c, "nonsense", "x", "", "k2").is_err());
        assert_eq!(list(&c, 10).unwrap().len(), 1);
    }

    #[test]
    fn reset_and_boss_reminders_fire_inside_their_lead_time() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let mut s = AppSettings::default();
        s.display_time_zone = "UTC".into();
        s.reset.confirmed = true;
        let boss = Boss {
            id: None, name: "Test Boss".into(), kind: "world".into(), region: "".into(), location: "".into(), requirements: "".into(),
            respawn_minutes: Some(60), schedule_note: "".into(), loot_notes: "".into(), reliability: "personal".into(), favourite: false,
            notify: true, source: "manual".into(), created_at: None, updated_at: None,
        }
        .save(&c)
        .unwrap();
        BossObservation { id: None, boss_id: boss.id.unwrap(), kind: "defeat".into(), observed_at: "2026-12-20T05:00:00Z".into(), notes: "".into(), source: "manual".into(), created_at: None, updated_at: None }
            .save(&c)
            .unwrap();
        // 06:40 UTC: daily reset (07:00) is within 30 min, boss (06:00) is past its 30-minute window.
        let at = due(&c, utc("2026-12-20T06:40:00Z"), &s).unwrap();
        assert!(at.iter().any(|p| p.category == "dailyReset" && p.body.contains("07:00")));
        assert!(!at.iter().any(|p| p.category == "boss"));
        // 05:56 UTC: boss estimated at 06:00, lead 5 min.
        let at = due(&c, utc("2026-12-20T05:56:00Z"), &s).unwrap();
        let b = at.iter().find(|p| p.category == "boss").unwrap();
        assert!(b.body.starts_with("Estimated"), "personal data is never shown as confirmed");
        assert!(!at.iter().any(|p| p.category == "dailyReset"));
    }
}
