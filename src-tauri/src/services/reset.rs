//! Daily and weekly reset calculations.
//!
//! A reset schedule is "HH:MM on <weekday> in <IANA time zone>". Nothing here
//! is hard-coded: the schedule comes from user settings, and the default is
//! marked unconfirmed until the user confirms it (see DATA_SOURCES.md).
//! All maths is done with chrono-tz, so daylight-saving changes (for example
//! Australia/Sydney) are handled by the time-zone database.

use crate::error::{invalid, AppResult};
use chrono::{DateTime, Datelike, Duration, LocalResult, NaiveDate, NaiveTime, TimeZone, Utc, Weekday};
use chrono_tz::Tz;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct ResetSchedule {
    /// "HH:MM", 24-hour clock, in `time_zone`.
    pub daily_time: String,
    /// ISO weekday of the weekly reset: 1 = Monday ... 7 = Sunday.
    pub weekly_day: u8,
    /// IANA time-zone name the schedule is defined in, for example "UTC" or "Asia/Seoul".
    pub time_zone: String,
    /// False until the user has checked the schedule against the game.
    pub confirmed: bool,
}

impl Default for ResetSchedule {
    fn default() -> Self {
        // Community-reported, unverified. Shown with a warning until confirmed.
        ResetSchedule { daily_time: "07:00".into(), weekly_day: 3, time_zone: "UTC".into(), confirmed: false }
    }
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct ResetState {
    pub now: String,
    pub daily_start: String,
    pub daily_next: String,
    pub weekly_start: String,
    pub weekly_next: String,
    /// Period keys used to store task progress.
    pub daily_key: String,
    pub weekly_key: String,
    pub confirmed: bool,
    pub schedule_time_zone: String,
}

pub fn parse_tz(name: &str) -> AppResult<Tz> {
    name.parse::<Tz>().or_else(|_| invalid(format!("Unknown time zone '{name}'.")))
}

pub fn parse_hhmm(s: &str) -> AppResult<NaiveTime> {
    NaiveTime::parse_from_str(s.trim(), "%H:%M").or_else(|_| invalid(format!("'{s}' is not a time like 07:00.")))
}

fn weekday(n: u8) -> AppResult<Weekday> {
    Ok(match n {
        1 => Weekday::Mon, 2 => Weekday::Tue, 3 => Weekday::Wed, 4 => Weekday::Thu,
        5 => Weekday::Fri, 6 => Weekday::Sat, 7 => Weekday::Sun,
        _ => return invalid("Weekday must be 1 (Monday) to 7 (Sunday)."),
    })
}

/// Local wall-clock time -> instant. In a DST gap (the clock skips the time)
/// the reset happens at the first valid instant after the gap. When the time
/// occurs twice (clocks go back) the first occurrence is used.
pub fn resolve_local(tz: Tz, date: NaiveDate, time: NaiveTime) -> DateTime<Utc> {
    let naive = date.and_time(time);
    match tz.from_local_datetime(&naive) {
        LocalResult::Single(t) => t.with_timezone(&Utc),
        LocalResult::Ambiguous(a, b) => a.min(b).with_timezone(&Utc),
        LocalResult::None => {
            // Walk forward minute by minute (gaps are at most a few hours).
            let mut probe = naive;
            for _ in 0..(24 * 60) {
                probe += Duration::minutes(1);
                if let Some(t) = tz.from_local_datetime(&probe).earliest() {
                    return t.with_timezone(&Utc);
                }
            }
            Utc.from_utc_datetime(&naive)
        }
    }
}

pub fn last_daily(now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<DateTime<Utc>> {
    let tz = parse_tz(&s.time_zone)?;
    let t = parse_hhmm(&s.daily_time)?;
    let local_date = now.with_timezone(&tz).date_naive();
    for back in 0..3 {
        let cand = resolve_local(tz, local_date - Duration::days(back), t);
        if cand <= now {
            return Ok(cand);
        }
    }
    unreachable!("a daily reset always occurs within the last 3 local days")
}

pub fn next_daily(now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<DateTime<Utc>> {
    let tz = parse_tz(&s.time_zone)?;
    let t = parse_hhmm(&s.daily_time)?;
    let local_date = now.with_timezone(&tz).date_naive();
    for fwd in 0..3 {
        let cand = resolve_local(tz, local_date + Duration::days(fwd), t);
        if cand > now {
            return Ok(cand);
        }
    }
    unreachable!("a daily reset always occurs within the next 3 local days")
}

pub fn last_weekly(now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<DateTime<Utc>> {
    let tz = parse_tz(&s.time_zone)?;
    let t = parse_hhmm(&s.daily_time)?;
    let wd = weekday(s.weekly_day)?;
    let local_date = now.with_timezone(&tz).date_naive();
    for back in 0..15 {
        let d = local_date - Duration::days(back);
        if d.weekday() == wd {
            let cand = resolve_local(tz, d, t);
            if cand <= now {
                return Ok(cand);
            }
        }
    }
    unreachable!("a weekly reset always occurs within 15 days")
}

pub fn next_weekly(now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<DateTime<Utc>> {
    let tz = parse_tz(&s.time_zone)?;
    let t = parse_hhmm(&s.daily_time)?;
    let wd = weekday(s.weekly_day)?;
    let local_date = now.with_timezone(&tz).date_naive();
    for fwd in 0..15 {
        let d = local_date + Duration::days(fwd);
        if d.weekday() == wd {
            let cand = resolve_local(tz, d, t);
            if cand > now {
                return Ok(cand);
            }
        }
    }
    unreachable!("a weekly reset always occurs within 15 days")
}

/// Key for an every-N-days task: counts N-day blocks of daily resets since a
/// fixed anchor date in the schedule's own time zone.
pub fn interval_key(now: DateTime<Utc>, s: &ResetSchedule, days: i64) -> AppResult<String> {
    let tz = parse_tz(&s.time_zone)?;
    let start = last_daily(now, s)?;
    let day = start.with_timezone(&tz).date_naive();
    let anchor = NaiveDate::from_ymd_opt(2024, 1, 1).expect("valid date");
    let block = (day - anchor).num_days().div_euclid(days.max(1));
    Ok(format!("i{days}:{block}"))
}

pub fn state(now: DateTime<Utc>, s: &ResetSchedule) -> AppResult<ResetState> {
    let ds = last_daily(now, s)?;
    let ws = last_weekly(now, s)?;
    Ok(ResetState {
        now: now.to_rfc3339(),
        daily_start: ds.to_rfc3339(),
        daily_next: next_daily(now, s)?.to_rfc3339(),
        weekly_start: ws.to_rfc3339(),
        weekly_next: next_weekly(now, s)?.to_rfc3339(),
        daily_key: format!("d:{}", ds.format("%Y-%m-%dT%H:%MZ")),
        weekly_key: format!("w:{}", ws.format("%Y-%m-%dT%H:%MZ")),
        confirmed: s.confirmed,
        schedule_time_zone: s.time_zone.clone(),
    })
}

/// Turns what the game shows ("daily reset in 5h 12m") into a reset time of
/// day in the given zone, rounded to the nearest 5 minutes.
pub fn daily_time_from_countdown(now: DateTime<Utc>, minutes_until: i64, tz_name: &str) -> AppResult<String> {
    if !(0..=(24 * 60)).contains(&minutes_until) {
        return invalid("The countdown must be between 0 and 24 hours.");
    }
    let tz = parse_tz(tz_name)?;
    let at = (now + Duration::minutes(minutes_until)).with_timezone(&tz);
    let mins = (at.hour_min() + 2) / 5 * 5 % (24 * 60);
    Ok(format!("{:02}:{:02}", mins / 60, mins % 60))
}

trait HourMin {
    fn hour_min(&self) -> i64;
}
impl<T: chrono::Timelike> HourMin for T {
    fn hour_min(&self) -> i64 {
        self.hour() as i64 * 60 + self.minute() as i64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn utc(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }
    fn sched(time: &str, day: u8, tz: &str) -> ResetSchedule {
        ResetSchedule { daily_time: time.into(), weekly_day: day, time_zone: tz.into(), confirmed: true }
    }

    #[test]
    fn daily_reset_utc() {
        let s = sched("07:00", 3, "UTC");
        assert_eq!(last_daily(utc("2026-12-20T06:59:00Z"), &s).unwrap(), utc("2026-12-19T07:00:00Z"));
        assert_eq!(last_daily(utc("2026-12-20T07:00:00Z"), &s).unwrap(), utc("2026-12-20T07:00:00Z"));
        assert_eq!(next_daily(utc("2026-12-20T07:00:00Z"), &s).unwrap(), utc("2026-12-21T07:00:00Z"));
    }

    #[test]
    fn weekly_reset_wednesday() {
        let s = sched("07:00", 3, "UTC");
        // 2026-12-20 is a Sunday; the last Wednesday was the 16th.
        assert_eq!(last_weekly(utc("2026-12-20T12:00:00Z"), &s).unwrap(), utc("2026-12-16T07:00:00Z"));
        assert_eq!(next_weekly(utc("2026-12-20T12:00:00Z"), &s).unwrap(), utc("2026-12-23T07:00:00Z"));
        // Exactly at the reset instant the new week has started.
        assert_eq!(last_weekly(utc("2026-12-23T07:00:00Z"), &s).unwrap(), utc("2026-12-23T07:00:00Z"));
        // One second before, still the previous week.
        assert_eq!(last_weekly(utc("2026-12-23T06:59:59Z"), &s).unwrap(), utc("2026-12-16T07:00:00Z"));
    }

    #[test]
    fn sydney_schedule_follows_daylight_saving() {
        // Sydney: AEDT (UTC+11) until the first Sunday of April 2026 (5 Apr), AEST (UTC+10) after.
        let s = sched("05:00", 3, "Australia/Sydney");
        assert_eq!(last_daily(utc("2026-04-04T12:00:00Z"), &s).unwrap(), utc("2026-04-03T18:00:00Z")); // 05:00 AEDT
        assert_eq!(last_daily(utc("2026-04-06T12:00:00Z"), &s).unwrap(), utc("2026-04-05T19:00:00Z")); // 05:00 AEST
        // DST starts first Sunday of October (4 Oct 2026): back to UTC+11.
        assert_eq!(last_daily(utc("2026-10-05T12:00:00Z"), &s).unwrap(), utc("2026-10-04T18:00:00Z"));
    }

    #[test]
    fn utc_schedule_shown_in_sydney_moves_by_an_hour_across_dst() {
        let s = sched("07:00", 3, "UTC");
        let tz: Tz = "Australia/Sydney".parse().unwrap();
        let summer = next_daily(utc("2026-01-10T00:00:00Z"), &s).unwrap().with_timezone(&tz);
        let winter = next_daily(utc("2026-07-10T00:00:00Z"), &s).unwrap().with_timezone(&tz);
        assert_eq!(summer.format("%H:%M").to_string(), "18:00");
        assert_eq!(winter.format("%H:%M").to_string(), "17:00");
    }

    #[test]
    fn reset_inside_dst_gap_moves_after_the_gap() {
        // Sydney skips 02:00-03:00 on 4 Oct 2026.
        let s = sched("02:30", 7, "Australia/Sydney");
        let r = next_daily(utc("2026-10-03T12:00:00Z"), &s).unwrap();
        assert_eq!(r, utc("2026-10-03T16:00:00Z")); // 03:00 AEDT, the first valid minute
        // Ambiguous hour (5 Apr 2026, 02:00-03:00 occurs twice): first occurrence.
        let r2 = next_daily(utc("2026-04-04T12:00:00Z"), &s).unwrap();
        assert_eq!(r2, utc("2026-04-04T15:30:00Z")); // 02:30 AEDT (UTC+11)
    }

    #[test]
    fn periods_are_contiguous_over_a_year() {
        let s = sched("05:00", 3, "Australia/Sydney");
        let mut t = utc("2026-01-01T00:00:00Z");
        let end = utc("2027-01-01T00:00:00Z");
        while t < end {
            let start = last_daily(t, &s).unwrap();
            let next = next_daily(t, &s).unwrap();
            assert!(start <= t && t < next);
            let len = (next - start).num_hours();
            assert!((23..=25).contains(&len), "day length {len}h at {t}");
            t += Duration::minutes(97);
        }
    }

    #[test]
    fn countdown_to_time_of_day() {
        // 2026-12-20 10:02 UTC + 5h 0m = 15:02 -> rounds to 15:00.
        assert_eq!(daily_time_from_countdown(utc("2026-12-20T10:02:00Z"), 300, "UTC").unwrap(), "15:00");
        // Same instant seen from Sydney (UTC+11 in December): 02:00 next day.
        assert_eq!(daily_time_from_countdown(utc("2026-12-20T10:02:00Z"), 300, "Australia/Sydney").unwrap(), "02:00");
        // 23:58 rounds up to midnight.
        assert_eq!(daily_time_from_countdown(utc("2026-12-20T23:00:00Z"), 58, "UTC").unwrap(), "00:00");
        assert!(daily_time_from_countdown(utc("2026-12-20T10:00:00Z"), -1, "UTC").is_err());
    }

    #[test]
    fn bad_input_is_rejected() {
        let now = utc("2026-12-20T00:00:00Z");
        assert!(last_daily(now, &sched("25:00", 3, "UTC")).is_err());
        assert!(last_daily(now, &sched("07:00", 3, "Mars/Base")).is_err());
        assert!(last_weekly(now, &sched("07:00", 9, "UTC")).is_err());
    }

    #[test]
    fn interval_keys_change_every_n_days() {
        let s = sched("07:00", 3, "UTC");
        let a = interval_key(utc("2026-12-20T08:00:00Z"), &s, 3).unwrap();
        let b = interval_key(utc("2026-12-21T08:00:00Z"), &s, 3).unwrap();
        let c = interval_key(utc("2026-12-23T08:00:00Z"), &s, 3).unwrap();
        assert!(a == b || b == c);
        assert_ne!(a, c);
    }
}
