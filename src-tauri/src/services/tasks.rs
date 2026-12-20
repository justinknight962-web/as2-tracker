//! Daily / weekly checklist. Progress is stored per (task, scope, period), so a
//! new period simply starts at zero and old periods stay as history.

use super::reset::{interval_key, state, ResetSchedule};
use crate::database::entities::{Character, DailyTask, ListFilter, Record};
use crate::error::{AppError, AppResult};
use chrono::{DateTime, Duration, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct TaskBoardRow {
    pub task: DailyTask,
    pub scope_key: String,
    pub period_key: String,
    pub count: i64,
    pub done: bool,
    /// Other characters that share this row's progress (server/account scope).
    pub shared_with: Vec<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct CharacterProgress {
    pub character_id: i64,
    pub name: String,
    pub done: i64,
    pub total: i64,
    pub daily_done: i64,
    pub daily_total: i64,
    pub weekly_done: i64,
    pub weekly_total: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct TaskHistoryRow {
    pub task_id: i64,
    pub task_name: String,
    pub scope_key: String,
    pub period_key: String,
    pub count: i64,
    pub target: i64,
    pub completed_at: Option<String>,
    pub updated_at: String,
}

pub fn scope_key(task: &DailyTask, ch: &Character) -> String {
    match task.scope.as_str() {
        "account" => "account".into(),
        "server" if !ch.server.trim().is_empty() => format!("srv:{}|{}", ch.region.trim().to_lowercase(), ch.server.trim().to_lowercase()),
        _ => format!("char:{}", ch.id.unwrap_or(0)),
    }
}

pub fn period_key(task: &DailyTask, now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<String> {
    let st = state(now, s)?;
    Ok(match task.period.as_str() {
        "daily" => st.daily_key,
        "weekly" => st.weekly_key,
        "interval" => interval_key(now, s, task.interval_days)?,
        _ => "once".into(),
    })
}

fn count_of(conn: &Connection, task_id: i64, scope: &str, period: &str) -> AppResult<i64> {
    Ok(conn
        .query_row("SELECT count FROM task_progress WHERE task_id=?1 AND scope_key=?2 AND period_key=?3", params![task_id, scope, period], |r| r.get(0))
        .optional()?
        .unwrap_or(0))
}

fn character(conn: &Connection, id: i64) -> AppResult<Character> {
    Character::get(conn, id).map_err(|_| AppError::Validation("Pick or create a character first.".into()))
}

pub fn board(conn: &Connection, character_id: i64, now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<Vec<TaskBoardRow>> {
    let ch = character(conn, character_id)?;
    let all_chars = Character::list(conn, &ListFilter::default())?;
    let mut out = Vec::new();
    for t in DailyTask::list(conn, &ListFilter::default())?.into_iter().filter(|t| t.enabled) {
        let scope = scope_key(&t, &ch);
        let period = period_key(&t, now, s)?;
        let count = count_of(conn, t.id.unwrap_or(0), &scope, &period)?;
        let shared_with = if t.scope == "character" {
            vec![]
        } else {
            all_chars.iter().filter(|c| c.id != ch.id && !c.archived && scope_key(&t, c) == scope).map(|c| c.name.clone()).collect()
        };
        out.push(TaskBoardRow { done: count >= t.target_count, task: t, scope_key: scope, period_key: period, count, shared_with });
    }
    Ok(out)
}

pub fn set_count(conn: &Connection, task_id: i64, character_id: i64, count: i64, now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<TaskBoardRow> {
    let t = DailyTask::get(conn, task_id)?;
    let ch = character(conn, character_id)?;
    let scope = scope_key(&t, &ch);
    let period = period_key(&t, now, s)?;
    let c = count.clamp(0, t.target_count);
    let completed = if c >= t.target_count { Some(now.to_rfc3339()) } else { None };
    conn.execute(
        "INSERT INTO task_progress (task_id, scope_key, period_key, count, completed_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(task_id, scope_key, period_key) DO UPDATE SET count = excluded.count,
           completed_at = CASE WHEN excluded.count >= ?7 THEN COALESCE(task_progress.completed_at, excluded.completed_at) ELSE NULL END,
           updated_at = excluded.updated_at",
        params![task_id, scope, period, c, completed, now.to_rfc3339(), t.target_count],
    )?;
    Ok(TaskBoardRow { done: c >= t.target_count, task: t, scope_key: scope, period_key: period, count: c, shared_with: vec![] })
}

/// Manual reset: clears the current period for one character's tasks
/// (character-scoped only, or all scopes it can see when `include_shared`).
pub fn reset_current(conn: &Connection, character_id: i64, include_shared: bool, now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<usize> {
    let rows = board(conn, character_id, now, s)?;
    let mut n = 0;
    for r in rows.iter().filter(|r| include_shared || r.task.scope == "character") {
        n += conn.execute(
            "DELETE FROM task_progress WHERE task_id=?1 AND scope_key=?2 AND period_key=?3",
            params![r.task.id, r.scope_key, r.period_key],
        )?;
    }
    Ok(n)
}

pub fn overview(conn: &Connection, now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<Vec<CharacterProgress>> {
    let mut out = Vec::new();
    for c in Character::list(conn, &ListFilter::default())?.into_iter().filter(|c| !c.archived) {
        let id = c.id.unwrap_or(0);
        let rows = board(conn, id, now, s)?;
        let tally = |p: &str| -> (i64, i64) {
            let r: Vec<_> = rows.iter().filter(|r| r.task.period == p).collect();
            (r.iter().filter(|r| r.done).count() as i64, r.len() as i64)
        };
        let (dd, dt) = tally("daily");
        let (wd, wt) = tally("weekly");
        out.push(CharacterProgress {
            character_id: id,
            name: c.name,
            done: rows.iter().filter(|r| r.done).count() as i64,
            total: rows.len() as i64,
            daily_done: dd,
            daily_total: dt,
            weekly_done: wd,
            weekly_total: wt,
        });
    }
    Ok(out)
}

pub fn history(conn: &Connection, days: i64, now: DateTime<Utc>) -> AppResult<Vec<TaskHistoryRow>> {
    let since = (now - Duration::days(days.clamp(1, 366))).to_rfc3339();
    let mut stmt = conn.prepare(
        "SELECT p.task_id, t.name, p.scope_key, p.period_key, p.count, t.target_count, p.completed_at, p.updated_at
         FROM task_progress p JOIN daily_tasks t ON t.id = p.task_id WHERE p.updated_at >= ?1 ORDER BY p.updated_at DESC LIMIT 2000",
    )?;
    let rows = stmt.query_map([since], |r| {
        Ok(TaskHistoryRow {
            task_id: r.get(0)?, task_name: r.get(1)?, scope_key: r.get(2)?, period_key: r.get(3)?,
            count: r.get(4)?, target: r.get(5)?, completed_at: r.get(6)?, updated_at: r.get(7)?,
        })
    })?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Db;

    fn utc(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }

    fn add_char(c: &Connection, name: &str, server: &str) -> i64 {
        Character {
            id: None, name: name.into(), region: "Global".into(), server: server.into(), class_name: "".into(), level: 1, faction: "".into(),
            gear_score: None, kina: 0, color: "#D4AF37".into(), profile_url: None, notes: "".into(), archived: false, sort_order: 0,
            source: "manual".into(), created_at: None, updated_at: None,
        }
        .save(c)
        .unwrap()
        .id
        .unwrap()
    }

    #[test]
    fn daily_progress_resets_at_the_daily_reset_and_server_tasks_are_shared() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let s = ResetSchedule { daily_time: "07:00".into(), weekly_day: 3, time_zone: "UTC".into(), confirmed: true };
        let a = add_char(&c, "A", "Siel");
        let b = add_char(&c, "B", "Siel");
        let other = add_char(&c, "C", "Israphel");
        let duty = DailyTask::list(&c, &ListFilter::default()).unwrap().into_iter().find(|t| t.name == "Duty Missions").unwrap();
        let nightmare = DailyTask::list(&c, &ListFilter::default()).unwrap().into_iter().find(|t| t.name == "Nightmare").unwrap();
        let t1 = utc("2026-12-20T08:00:00Z");
        set_count(&c, duty.id.unwrap(), a, 3, t1, &s).unwrap();
        set_count(&c, nightmare.id.unwrap(), a, 99, t1, &s).unwrap();

        let board_b = board(&c, b, t1, &s).unwrap();
        let duty_b = board_b.iter().find(|r| r.task.name == "Duty Missions").unwrap();
        assert_eq!(duty_b.count, 3, "server-scoped progress is shared on the same server");
        assert_eq!(duty_b.shared_with, vec!["A".to_string()]);
        assert_eq!(board_b.iter().find(|r| r.task.name == "Nightmare").unwrap().count, 0, "character-scoped progress is not shared");
        let board_c = board(&c, other, t1, &s).unwrap();
        assert_eq!(board_c.iter().find(|r| r.task.name == "Duty Missions").unwrap().count, 0);

        let board_a = board(&c, a, t1, &s).unwrap();
        let nm = board_a.iter().find(|r| r.task.name == "Nightmare").unwrap();
        assert_eq!(nm.count, 2, "counts are clamped to the target");
        assert!(nm.done);

        // Next day after 07:00 UTC everything daily starts over; history is kept.
        let t2 = utc("2026-12-21T07:00:00Z");
        assert!(board(&c, a, t2, &s).unwrap().iter().filter(|r| r.task.period == "daily").all(|r| r.count == 0));
        assert_eq!(history(&c, 7, t2).unwrap().len(), 2);
    }

    #[test]
    fn weekly_progress_survives_daily_reset_and_manual_reset_works() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let s = ResetSchedule { daily_time: "07:00".into(), weekly_day: 3, time_zone: "UTC".into(), confirmed: true };
        let a = add_char(&c, "A", "");
        let weekly = DailyTask::list(&c, &ListFilter::default()).unwrap().into_iter().find(|t| t.period == "weekly").unwrap();
        set_count(&c, weekly.id.unwrap(), a, 2, utc("2026-12-17T08:00:00Z"), &s).unwrap(); // Thursday
        let mon = utc("2026-12-21T08:00:00Z");
        assert_eq!(board(&c, a, mon, &s).unwrap().iter().find(|r| r.task.id == weekly.id).unwrap().count, 2);
        let wed = utc("2026-12-23T07:00:00Z");
        assert_eq!(board(&c, a, wed, &s).unwrap().iter().find(|r| r.task.id == weekly.id).unwrap().count, 0);
        assert_eq!(reset_current(&c, a, false, mon, &s).unwrap(), 1);
        assert_eq!(board(&c, a, mon, &s).unwrap().iter().find(|r| r.task.id == weekly.id).unwrap().count, 0);
        let ov = overview(&c, mon, &s).unwrap();
        assert_eq!(ov.len(), 1);
        assert!(ov[0].total > 0);
    }

    #[test]
    fn board_without_character_explains() {
        let db = Db::memory().unwrap();
        let s = ResetSchedule::default();
        let err = board(&db.conn(), 42, Utc::now(), &s).unwrap_err();
        assert!(err.to_string().contains("character"));
    }
}
