//! Typed application settings, stored as JSON in `app_settings`.
//! Unknown or missing fields fall back to defaults, so old settings files keep
//! working after updates.

use super::reset::ResetSchedule;
use crate::error::{invalid, AppResult};
use rusqlite::{Connection, OptionalExtension};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase", default)]
pub struct ThemeSettings {
    /// nexus (default gold), midnight, daylight, contrast, custom
    pub preset: String,
    pub accent: String,
    pub font_scale: f64,
    pub reduced_motion: bool,
    /// Colour-blind-friendly chart palette.
    pub colorblind_charts: bool,
    pub compact: bool,
}
impl Default for ThemeSettings {
    fn default() -> Self {
        ThemeSettings { preset: "nexus".into(), accent: "#D4AF37".into(), font_scale: 1.0, reduced_motion: false, colorblind_charts: false, compact: false }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase", default)]
pub struct NotificationSettings {
    pub desktop: bool,
    pub sound: bool,
    pub do_not_disturb: bool,
    pub daily_reset: bool,
    pub weekly_reset: bool,
    pub reset_lead_minutes: i64,
    pub bosses: bool,
    pub boss_lead_minutes: i64,
    pub farming_goals: bool,
    pub collections: bool,
    pub dungeons: bool,
    pub updates: bool,
}
impl Default for NotificationSettings {
    fn default() -> Self {
        NotificationSettings {
            desktop: true, sound: false, do_not_disturb: false, daily_reset: true, weekly_reset: true, reset_lead_minutes: 30,
            bosses: true, boss_lead_minutes: 5, farming_goals: true, collections: true, dungeons: true, updates: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutBinding {
    /// toggleDps, toggleQuests, toggleFarming, toggleMap, toggleEdit, resetCombat, hideAll
    pub action: String,
    /// Tauri accelerator, for example "CommandOrControl+Shift+D".
    pub accelerator: String,
    pub enabled: bool,
}

pub fn default_shortcuts() -> Vec<ShortcutBinding> {
    [
        ("toggleDps", "CommandOrControl+Shift+D"),
        ("toggleQuests", "CommandOrControl+Shift+Q"),
        ("toggleFarming", "CommandOrControl+Shift+F"),
        ("toggleMap", "CommandOrControl+Shift+M"),
        ("toggleEdit", "CommandOrControl+Shift+O"),
        ("resetCombat", "CommandOrControl+Shift+R"),
        ("hideAll", "CommandOrControl+Shift+H"),
    ]
    .into_iter()
    .map(|(a, k)| ShortcutBinding { action: a.into(), accelerator: k.into(), enabled: true })
    .collect()
}

/// One dashboard card: which widget, whether it is shown, and its width in
/// grid columns (1-3) and height (1-3 rows).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase", default)]
pub struct DashboardWidget {
    pub id: String,
    pub visible: bool,
    pub width: u8,
    pub height: u8,
}
impl Default for DashboardWidget {
    fn default() -> Self {
        DashboardWidget { id: String::new(), visible: true, width: 1, height: 1 }
    }
}

/// A saved dashboard arrangement. An empty list means "use the built-in default".
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase", default)]
pub struct DashboardLayout {
    pub name: String,
    pub widgets: Vec<DashboardWidget>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase", default)]
pub struct CombatSettings {
    pub idle_timeout_s: i64,
    pub rolling_window_s: i64,
    pub peak_window_s: i64,
    pub active_gap_s: i64,
    pub auto_save: bool,
    /// Days to keep non-favourite encounters. 0 = forever.
    pub retention_days: u32,
}
impl Default for CombatSettings {
    fn default() -> Self {
        CombatSettings { idle_timeout_s: 10, rolling_window_s: 5, peak_window_s: 5, active_gap_s: 5, auto_save: true, retention_days: 0 }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub onboarded: bool,
    pub language: String,
    /// global, kr, tw, or other text the user enters.
    pub region: String,
    pub server: String,
    /// IANA zone of the game server, shown next to local time.
    pub server_time_zone: String,
    /// IANA zone used to display times, or "system".
    pub display_time_zone: String,
    /// locale, iso, dmy, mdy
    pub date_format: String,
    /// locale, plain, compact
    pub number_format: String,
    pub theme: ThemeSettings,
    pub reset: ResetSchedule,
    pub notifications: NotificationSettings,
    pub shortcuts: Vec<ShortcutBinding>,
    pub shortcuts_enabled: bool,
    /// max, balanced, low
    pub performance_mode: String,
    pub combat: CombatSettings,
    #[ts(optional = nullable)]
    pub active_character_id: Option<i64>,
    pub demo_mode: bool,
    pub auto_backup: bool,
    pub backups_to_keep: u32,
    pub active_overlay_profile: String,
    pub close_to_tray: bool,
    /// Saved dashboard layouts (profiles). Empty = built-in default.
    pub dashboards: Vec<DashboardLayout>,
    pub active_dashboard: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        AppSettings {
            onboarded: false,
            language: "en".into(),
            region: "global".into(),
            server: String::new(),
            server_time_zone: "UTC".into(),
            display_time_zone: "system".into(),
            date_format: "locale".into(),
            number_format: "locale".into(),
            theme: ThemeSettings::default(),
            reset: ResetSchedule::default(),
            notifications: NotificationSettings::default(),
            shortcuts: default_shortcuts(),
            shortcuts_enabled: true,
            performance_mode: "balanced".into(),
            combat: CombatSettings::default(),
            active_character_id: None,
            demo_mode: true,
            auto_backup: true,
            backups_to_keep: 7,
            active_overlay_profile: "PvE".into(),
            close_to_tray: false,
            dashboards: Vec::new(),
            active_dashboard: "Default".into(),
        }
    }
}

impl AppSettings {
    pub fn validate(&self) -> AppResult<()> {
        super::reset::parse_tz(&self.server_time_zone)?;
        if self.display_time_zone != "system" {
            super::reset::parse_tz(&self.display_time_zone)?;
        }
        super::reset::parse_tz(&self.reset.time_zone)?;
        super::reset::parse_hhmm(&self.reset.daily_time)?;
        if !(1..=7).contains(&self.reset.weekly_day) {
            return invalid("Weekly reset day must be 1-7.");
        }
        crate::security::check_hex_color("Accent colour", &self.theme.accent)?;
        if !(0.75..=1.75).contains(&self.theme.font_scale) {
            return invalid("Text size must be between 75% and 175%.");
        }
        if !["max", "balanced", "low"].contains(&self.performance_mode.as_str()) {
            return invalid("Unknown performance mode.");
        }
        let c = &self.combat;
        if !(2..=600).contains(&c.idle_timeout_s) || !(1..=120).contains(&c.rolling_window_s) || !(1..=120).contains(&c.peak_window_s) || !(1..=120).contains(&c.active_gap_s) {
            return invalid("Combat timings are out of range.");
        }
        if !(0..=1440).contains(&self.notifications.boss_lead_minutes) || !(0..=1440).contains(&self.notifications.reset_lead_minutes) {
            return invalid("Notification lead time must be 0-1440 minutes.");
        }
        if !(1..=100).contains(&self.backups_to_keep) {
            return invalid("Keep between 1 and 100 backups.");
        }
        if self.shortcuts.len() > 32 {
            return invalid("Too many shortcuts.");
        }
        if self.dashboards.len() > 20 {
            return invalid("Keep at most 20 dashboard layouts.");
        }
        for d in &self.dashboards {
            if d.name.trim().is_empty() || d.name.chars().count() > 60 {
                return invalid("Dashboard layout names must be 1-60 characters.");
            }
            if d.widgets.len() > 40 {
                return invalid("A dashboard can hold at most 40 widgets.");
            }
            for w in &d.widgets {
                if w.id.is_empty() || w.id.len() > 40 || !(1..=3).contains(&w.width) || !(1..=3).contains(&w.height) {
                    return invalid("A dashboard widget has an invalid size or id.");
                }
            }
        }
        Ok(())
    }

    /// Refresh interval of the live meter and overlays.
    pub fn refresh_ms(&self) -> u64 {
        match self.performance_mode.as_str() {
            "max" => 100,
            "low" => 1000,
            _ => 250,
        }
    }
}

pub fn get_json<T: DeserializeOwned + Default>(conn: &Connection, key: &str) -> AppResult<T> {
    let raw: Option<String> = conn.query_row("SELECT value FROM app_settings WHERE key = ?1", [key], |r| r.get(0)).optional()?;
    Ok(match raw {
        // A damaged value falls back to defaults rather than blocking start-up.
        Some(s) => serde_json::from_str(&s).unwrap_or_else(|e| {
            tracing::warn!(key, error = %e, "settings value could not be read; using defaults");
            T::default()
        }),
        None => T::default(),
    })
}

pub fn put_json<T: Serialize>(conn: &Connection, key: &str, v: &T) -> AppResult<()> {
    let s = serde_json::to_string(v)?;
    conn.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        rusqlite::params![key, s],
    )?;
    Ok(())
}

pub fn load(conn: &Connection) -> AppResult<AppSettings> {
    get_json(conn, "app")
}

pub fn save(conn: &Connection, s: &AppSettings) -> AppResult<()> {
    s.validate()?;
    put_json(conn, "app", s)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Db;

    #[test]
    fn settings_persist_and_tolerate_old_or_damaged_values() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        assert_eq!(load(&c).unwrap(), AppSettings::default());
        let mut s = AppSettings::default();
        s.server = "Siel".into();
        s.reset.time_zone = "Australia/Sydney".into();
        s.theme.accent = "#5B9DFF".into();
        save(&c, &s).unwrap();
        assert_eq!(load(&c).unwrap(), s);
        // An older version that only stored a few fields.
        put_json(&c, "app", &serde_json::json!({"server": "Old", "onboarded": true})).unwrap();
        let old = load(&c).unwrap();
        assert_eq!(old.server, "Old");
        assert!(old.onboarded);
        assert_eq!(old.shortcuts.len(), 7);
        // Garbage falls back to defaults.
        c.execute("UPDATE app_settings SET value = '{broken' WHERE key = 'app'", []).unwrap();
        assert_eq!(load(&c).unwrap(), AppSettings::default());
    }

    #[test]
    fn invalid_settings_are_refused() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let mut s = AppSettings::default();
        s.server_time_zone = "Nowhere/City".into();
        assert!(save(&c, &s).is_err());
        let mut s = AppSettings::default();
        s.theme.accent = "gold".into();
        assert!(save(&c, &s).is_err());
        let mut s = AppSettings::default();
        s.combat.idle_timeout_s = 0;
        assert!(save(&c, &s).is_err());
        let mut s = AppSettings::default();
        s.dashboards = vec![DashboardLayout { name: "Mine".into(), widgets: vec![DashboardWidget { id: "resets".into(), visible: true, width: 4, height: 1 }] }];
        assert!(save(&c, &s).is_err());
        s.dashboards[0].widgets[0].width = 2;
        save(&c, &s).unwrap();
        assert_eq!(load(&c).unwrap().dashboards[0].widgets[0].width, 2);
    }
}
