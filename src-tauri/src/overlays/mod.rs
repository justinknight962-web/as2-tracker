//! Overlay windows: ordinary transparent, always-on-top OS windows created by
//! Tauri. Nothing is injected into the game. They appear over windowed and
//! borderless-windowed games, not over exclusive fullscreen.

use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder};
use ts_rs::TS;

pub const KINDS: [&str; 8] = ["dps", "quests", "farming", "bosses", "daily", "dungeons", "personal", "collections"];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct OverlayWidget {
    pub kind: String,
    pub visible: bool,
    #[ts(optional = nullable)]
    pub x: Option<f64>,
    #[ts(optional = nullable)]
    pub y: Option<f64>,
    pub width: f64,
    pub height: f64,
    pub opacity: f64,
    pub click_through: bool,
    pub locked: bool,
    pub font_scale: f64,
    pub compact: bool,
    #[ts(optional = nullable)]
    pub accent: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct OverlayProfile {
    pub id: i64,
    pub name: String,
    pub builtin: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub name: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub scale: f64,
    pub primary: bool,
}

pub fn label(kind: &str) -> String {
    format!("overlay-{kind}")
}

pub fn kind_of(label: &str) -> Option<&str> {
    label.strip_prefix("overlay-").filter(|k| KINDS.contains(k))
}

fn check_kind(kind: &str) -> AppResult<()> {
    if KINDS.contains(&kind) {
        Ok(())
    } else {
        Err(AppError::Validation(format!("Unknown overlay '{kind}'.")))
    }
}

pub fn default_widget(kind: &str) -> OverlayWidget {
    let (w, h) = match kind {
        "dps" => (340.0, 230.0),
        "personal" => (260.0, 170.0),
        "bosses" | "daily" | "quests" => (300.0, 260.0),
        _ => (280.0, 200.0),
    };
    OverlayWidget { kind: kind.into(), visible: false, x: None, y: None, width: w, height: h, opacity: 0.85, click_through: false, locked: false, font_scale: 1.0, compact: false, accent: None }
}

/// Overlays a built-in profile shows the first time it is applied.
pub fn preset(profile: &str) -> &'static [&'static str] {
    match profile {
        "PvE" => &["dps", "daily"],
        "Dungeon" => &["dps", "dungeons", "personal"],
        "Boss farming" => &["bosses", "dps"],
        "Questing" => &["quests", "daily"],
        "Resource farming" => &["farming", "collections"],
        "Minimal" => &["dps"],
        _ => &[],
    }
}

pub fn validate(w: &OverlayWidget) -> AppResult<()> {
    check_kind(&w.kind)?;
    let ok = (0.2..=1.0).contains(&w.opacity)
        && (120.0..=2000.0).contains(&w.width)
        && (60.0..=2000.0).contains(&w.height)
        && (0.6..=2.0).contains(&w.font_scale)
        && w.x.map_or(true, |v| v.is_finite() && v.abs() < 100_000.0)
        && w.y.map_or(true, |v| v.is_finite() && v.abs() < 100_000.0);
    if !ok {
        return Err(AppError::Validation("Overlay settings are out of range.".into()));
    }
    if let Some(a) = &w.accent {
        crate::security::check_hex_color("Overlay colour", a)?;
    }
    Ok(())
}

pub fn profiles(conn: &Connection) -> AppResult<Vec<OverlayProfile>> {
    let mut stmt = conn.prepare("SELECT id, name, builtin FROM overlay_profiles ORDER BY builtin DESC, id")?;
    let rows = stmt.query_map([], |r| Ok(OverlayProfile { id: r.get(0)?, name: r.get(1)?, builtin: r.get(2)? }))?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

fn profile_id(conn: &Connection, name: &str) -> AppResult<i64> {
    conn.query_row("SELECT id FROM overlay_profiles WHERE name = ?1", [name], |r| r.get(0))
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Overlay profile '{name}'")))
}

pub fn widgets(conn: &Connection, profile: &str) -> AppResult<Vec<OverlayWidget>> {
    let pid = profile_id(conn, profile)?;
    let mut stmt = conn.prepare("SELECT kind, visible, x, y, width, height, opacity, click_through, locked, font_scale, compact, accent FROM overlay_widgets WHERE profile_id = ?1")?;
    let stored: Vec<OverlayWidget> = stmt
        .query_map([pid], |r| {
            Ok(OverlayWidget {
                kind: r.get(0)?, visible: r.get(1)?, x: r.get(2)?, y: r.get(3)?, width: r.get(4)?, height: r.get(5)?, opacity: r.get(6)?,
                click_through: r.get(7)?, locked: r.get(8)?, font_scale: r.get(9)?, compact: r.get(10)?, accent: r.get(11)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(KINDS.iter().map(|k| stored.iter().find(|w| w.kind == *k).cloned().unwrap_or_else(|| default_widget(k))).collect())
}

pub fn save_widget(conn: &Connection, profile: &str, w: &OverlayWidget) -> AppResult<()> {
    validate(w)?;
    let pid = profile_id(conn, profile)?;
    conn.execute(
        "INSERT INTO overlay_widgets (profile_id, kind, visible, x, y, width, height, opacity, click_through, locked, font_scale, compact, accent, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(profile_id, kind) DO UPDATE SET visible=excluded.visible, x=excluded.x, y=excluded.y, width=excluded.width, height=excluded.height,
           opacity=excluded.opacity, click_through=excluded.click_through, locked=excluded.locked, font_scale=excluded.font_scale,
           compact=excluded.compact, accent=excluded.accent, updated_at=excluded.updated_at",
        params![pid, w.kind, w.visible, w.x, w.y, w.width, w.height, w.opacity, w.click_through, w.locked, w.font_scale, w.compact, w.accent],
    )?;
    Ok(())
}

pub fn has_rows(conn: &Connection, profile: &str) -> AppResult<bool> {
    let pid = profile_id(conn, profile)?;
    Ok(conn.query_row("SELECT count(*) FROM overlay_widgets WHERE profile_id = ?1", [pid], |r| r.get::<_, i64>(0))? > 0)
}

pub fn create_profile(conn: &Connection, name: &str, copy_from: Option<&str>) -> AppResult<()> {
    crate::security::require_name("Profile name", name)?;
    conn.execute("INSERT INTO overlay_profiles (name, builtin) VALUES (?1, 0)", [name.trim()])
        .map_err(|_| AppError::Validation("A profile with that name already exists.".into()))?;
    if let Some(src) = copy_from {
        for w in widgets(conn, src)? {
            save_widget(conn, name.trim(), &w)?;
        }
    }
    Ok(())
}

pub fn delete_profile(conn: &Connection, name: &str) -> AppResult<()> {
    let n = conn.execute("DELETE FROM overlay_profiles WHERE name = ?1 AND builtin = 0", [name])?;
    if n == 0 {
        return Err(AppError::Validation("Built-in profiles cannot be deleted (you can restore their defaults).".into()));
    }
    Ok(())
}

pub fn reset_profile(conn: &Connection, name: &str) -> AppResult<()> {
    let pid = profile_id(conn, name)?;
    conn.execute("DELETE FROM overlay_widgets WHERE profile_id = ?1", [pid])?;
    Ok(())
}

pub fn monitors(app: &AppHandle) -> Vec<MonitorInfo> {
    let primary = app.primary_monitor().ok().flatten().map(|m| *m.position());
    app.available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| {
            let s = m.scale_factor();
            let p = m.position();
            let z = m.size();
            MonitorInfo {
                name: m.name().cloned().unwrap_or_else(|| "Display".into()),
                x: p.x as f64 / s,
                y: p.y as f64 / s,
                width: z.width as f64 / s,
                height: z.height as f64 / s,
                scale: s,
                primary: primary.map(|pp| pp == *p).unwrap_or(false),
            }
        })
        .collect()
}

/// A position is kept only if most of the title strip is on some monitor.
pub fn on_screen(mons: &[MonitorInfo], x: f64, y: f64, w: f64) -> bool {
    mons.iter().any(|m| x + w * 0.25 >= m.x && x + w * 0.75 <= m.x + m.width && y >= m.y && y + 24.0 <= m.y + m.height)
}

fn default_position(mons: &[MonitorInfo], w: &OverlayWidget) -> (f64, f64) {
    let m = mons.iter().find(|m| m.primary).or_else(|| mons.first());
    let idx = KINDS.iter().position(|k| *k == w.kind).unwrap_or(0) as f64;
    match m {
        Some(m) => (m.x + m.width - w.width - 40.0, m.y + 80.0 + idx * 36.0),
        None => (100.0, 100.0 + idx * 36.0),
    }
}

/// Opens (or updates) the overlay window for `w`.
pub fn open(app: &AppHandle, w: &OverlayWidget, edit_mode: bool) -> AppResult<()> {
    validate(w)?;
    let lbl = label(&w.kind);
    let click_through = w.click_through && !edit_mode;
    if let Some(win) = app.get_webview_window(&lbl) {
        win.set_size(LogicalSize::new(w.width, w.height))?;
        win.set_ignore_cursor_events(click_through)?;
        win.show()?;
        return Ok(());
    }
    let mons = monitors(app);
    let (x, y) = match (w.x, w.y) {
        (Some(x), Some(y)) if on_screen(&mons, x, y, w.width) => (x, y),
        _ => default_position(&mons, w),
    };
    let url = WebviewUrl::App(format!("index.html#/overlay/{}", w.kind).into());
    let builder = WebviewWindowBuilder::new(app, &lbl, url)
        .title(format!("AS2 Tracker overlay: {}", w.kind))
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(true)
        .shadow(false)
        .focused(false)
        .visible(true)
        .min_inner_size(120.0, 60.0)
        .inner_size(w.width, w.height)
        .position(x, y);
    #[cfg(not(target_os = "macos"))]
    let builder = builder.transparent(true);
    let win = builder.build()?;
    win.set_ignore_cursor_events(click_through)?;
    let _ = win.set_position(LogicalPosition::new(x, y));
    Ok(())
}

pub fn close(app: &AppHandle, kind: &str) -> AppResult<()> {
    if let Some(win) = app.get_webview_window(&label(kind)) {
        win.destroy()?;
    }
    Ok(())
}

pub fn is_open(app: &AppHandle, kind: &str) -> bool {
    app.get_webview_window(&label(kind)).map(|w| w.is_visible().unwrap_or(false)).unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Db;

    #[test]
    fn overlay_settings_persist_per_profile() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let ws = widgets(&c, "PvE").unwrap();
        assert_eq!(ws.len(), KINDS.len());
        assert!(!has_rows(&c, "PvE").unwrap());
        let mut dps = default_widget("dps");
        dps.visible = true;
        dps.x = Some(1200.0);
        dps.y = Some(80.0);
        dps.opacity = 0.6;
        dps.click_through = true;
        save_widget(&c, "PvE", &dps).unwrap();
        assert_eq!(widgets(&c, "PvE").unwrap()[0], dps);
        assert!(!widgets(&c, "Dungeon").unwrap()[0].visible, "profiles are independent");
        create_profile(&c, "Mine", Some("PvE")).unwrap();
        assert_eq!(widgets(&c, "Mine").unwrap()[0], dps);
        assert!(create_profile(&c, "Mine", None).is_err());
        assert!(delete_profile(&c, "PvE").is_err());
        delete_profile(&c, "Mine").unwrap();
        reset_profile(&c, "PvE").unwrap();
        assert_eq!(widgets(&c, "PvE").unwrap()[0], default_widget("dps"));
    }

    #[test]
    fn invalid_overlay_values_are_refused() {
        let db = Db::memory().unwrap();
        let c = db.conn();
        let mut w = default_widget("dps");
        w.opacity = 0.0;
        assert!(save_widget(&c, "PvE", &w).is_err());
        let mut w = default_widget("nope");
        w.kind = "nope".into();
        assert!(save_widget(&c, "PvE", &w).is_err());
    }

    #[test]
    fn off_screen_positions_are_detected() {
        let mons = vec![
            MonitorInfo { name: "A".into(), x: 0.0, y: 0.0, width: 1920.0, height: 1080.0, scale: 1.0, primary: true },
            MonitorInfo { name: "B".into(), x: 1920.0, y: 0.0, width: 2560.0, height: 1440.0, scale: 1.25, primary: false },
        ];
        assert!(on_screen(&mons, 100.0, 100.0, 300.0));
        assert!(on_screen(&mons, 3000.0, 200.0, 300.0), "second monitor");
        assert!(!on_screen(&mons, -2000.0, 100.0, 300.0), "monitor that was unplugged");
        assert!(!on_screen(&mons, 100.0, 5000.0, 300.0));
    }
}
