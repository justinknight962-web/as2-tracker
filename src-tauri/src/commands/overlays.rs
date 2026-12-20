use super::logged;
use crate::error::AppResult;
use crate::overlays::{self, MonitorInfo, OverlayProfile, OverlayWidget};
use crate::state::AppState;
use serde::Serialize;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, Manager, State};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct OverlayState {
    pub profile: String,
    pub edit_mode: bool,
    pub widgets: Vec<OverlayWidget>,
    /// Kinds whose window is currently open.
    pub open: Vec<String>,
}

fn emit_overlay_state(app: &AppHandle, state: &AppState) {
    if let Ok(s) = current(app, state) {
        let _ = app.emit("overlay://state", s);
    }
}

pub fn current(app: &AppHandle, state: &AppState) -> AppResult<OverlayState> {
    let profile = state.settings().active_overlay_profile;
    let widgets = overlays::widgets(&state.db.conn(), &profile)?;
    let open = overlays::KINDS.iter().filter(|k| overlays::is_open(app, k)).map(|k| k.to_string()).collect();
    Ok(OverlayState { profile, edit_mode: state.overlay_edit.load(Ordering::Relaxed), widgets, open })
}

/// Shows or hides one overlay and remembers the choice in the active profile.
pub fn toggle(app: &AppHandle, state: &AppState, kind: &str, show: Option<bool>) -> AppResult<bool> {
    let profile = state.settings().active_overlay_profile;
    let mut w = overlays::widgets(&state.db.conn(), &profile)?.into_iter().find(|w| w.kind == kind).ok_or_else(|| crate::error::AppError::Validation("Unknown overlay.".into()))?;
    let on = show.unwrap_or(!overlays::is_open(app, kind));
    w.visible = on;
    overlays::save_widget(&state.db.conn(), &profile, &w)?;
    if on {
        overlays::open(app, &w, state.overlay_edit.load(Ordering::Relaxed))?;
    } else {
        overlays::close(app, kind)?;
    }
    emit_overlay_state(app, state);
    Ok(on)
}

/// Opens the overlays marked visible in the active profile (start-up and profile switch).
pub fn restore(app: &AppHandle, state: &AppState) -> AppResult<()> {
    let profile = state.settings().active_overlay_profile;
    let edit = state.overlay_edit.load(Ordering::Relaxed);
    for w in overlays::widgets(&state.db.conn(), &profile)? {
        let r = if w.visible { overlays::open(app, &w, edit) } else { overlays::close(app, &w.kind) };
        if let Err(e) = r {
            state.note_error("overlay", &format!("Could not open the {} overlay: {e}", w.kind));
        }
    }
    emit_overlay_state(app, state);
    Ok(())
}

pub fn set_edit(app: &AppHandle, state: &AppState, on: bool) -> AppResult<()> {
    state.overlay_edit.store(on, Ordering::Relaxed);
    let profile = state.settings().active_overlay_profile;
    for w in overlays::widgets(&state.db.conn(), &profile)? {
        if let Some(win) = app.get_webview_window(&overlays::label(&w.kind)) {
            let _ = win.set_ignore_cursor_events(w.click_through && !on);
        }
    }
    let _ = app.emit("overlay://edit", on);
    emit_overlay_state(app, state);
    Ok(())
}

/// Hides every overlay window without changing saved visibility; a second
/// call brings the saved ones back.
pub fn hide_all(app: &AppHandle, state: &AppState) -> AppResult<()> {
    let any_open = overlays::KINDS.iter().any(|k| overlays::is_open(app, k));
    if any_open {
        for k in overlays::KINDS {
            overlays::close(app, k)?;
        }
        emit_overlay_state(app, state);
        Ok(())
    } else {
        restore(app, state)
    }
}

#[tauri::command]
pub async fn overlay_state(app: AppHandle, state: State<'_, AppState>) -> AppResult<OverlayState> {
    current(&app, &state)
}

#[tauri::command]
pub async fn overlay_profiles(state: State<'_, AppState>) -> AppResult<Vec<OverlayProfile>> {
    overlays::profiles(&state.db.conn())
}

#[tauri::command]
pub async fn overlay_save_widget(app: AppHandle, state: State<'_, AppState>, widget: OverlayWidget) -> AppResult<()> {
    let profile = state.settings().active_overlay_profile;
    logged(&state, "overlay_save_widget", overlays::save_widget(&state.db.conn(), &profile, &widget))?;
    if overlays::is_open(&app, &widget.kind) {
        overlays::open(&app, &widget, state.overlay_edit.load(Ordering::Relaxed))?;
    }
    let _ = app.emit("overlay://widget", &widget);
    emit_overlay_state(&app, &state);
    Ok(())
}

#[tauri::command]
pub async fn overlay_toggle(app: AppHandle, state: State<'_, AppState>, kind: String, show: Option<bool>) -> AppResult<bool> {
    let r = toggle(&app, &state, &kind, show);
    logged(&state, "overlay_toggle", r)
}

#[tauri::command]
pub async fn overlay_apply_profile(app: AppHandle, state: State<'_, AppState>, name: String) -> AppResult<()> {
    let conn_ok = overlays::profiles(&state.db.conn())?.iter().any(|p| p.name == name);
    if !conn_ok {
        return Err(crate::error::AppError::NotFound(format!("Overlay profile '{name}'")));
    }
    {
        let mut s = state.settings();
        s.active_overlay_profile = name.clone();
        crate::services::settings::save(&state.db.conn(), &s)?;
        if let Ok(mut w) = state.settings.write() {
            *w = s;
        }
    }
    // First use of a built-in profile: show its preset overlays.
    if !overlays::has_rows(&state.db.conn(), &name)? {
        for k in overlays::preset(&name) {
            let mut w = overlays::default_widget(k);
            w.visible = true;
            overlays::save_widget(&state.db.conn(), &name, &w)?;
        }
    }
    let r = restore(&app, &state);
    logged(&state, "overlay_apply_profile", r)
}

#[tauri::command]
pub async fn overlay_create_profile(state: State<'_, AppState>, name: String, copy_from: Option<String>) -> AppResult<()> {
    overlays::create_profile(&state.db.conn(), &name, copy_from.as_deref())
}

#[tauri::command]
pub async fn overlay_delete_profile(app: AppHandle, state: State<'_, AppState>, name: String) -> AppResult<()> {
    overlays::delete_profile(&state.db.conn(), &name)?;
    if state.settings().active_overlay_profile == name {
        let mut s = state.settings();
        s.active_overlay_profile = "PvE".into();
        crate::services::settings::save(&state.db.conn(), &s)?;
        if let Ok(mut w) = state.settings.write() {
            *w = s;
        }
        restore(&app, &state)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn overlay_reset_profile(app: AppHandle, state: State<'_, AppState>, name: String) -> AppResult<()> {
    overlays::reset_profile(&state.db.conn(), &name)?;
    if state.settings().active_overlay_profile == name {
        restore(&app, &state)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn overlay_set_edit(app: AppHandle, state: State<'_, AppState>, enabled: bool) -> AppResult<()> {
    set_edit(&app, &state, enabled)
}

#[tauri::command]
pub async fn overlay_hide_all(app: AppHandle, state: State<'_, AppState>) -> AppResult<()> {
    hide_all(&app, &state)
}

#[tauri::command]
pub async fn overlay_monitors(app: AppHandle) -> AppResult<Vec<MonitorInfo>> {
    Ok(overlays::monitors(&app))
}

/// Moves an overlay to the top-right corner of a monitor (multi-monitor setups).
#[tauri::command]
pub async fn overlay_move_to_monitor(app: AppHandle, state: State<'_, AppState>, kind: String, monitor: usize) -> AppResult<()> {
    let mons = overlays::monitors(&app);
    let m = mons.get(monitor).ok_or_else(|| crate::error::AppError::Validation("That monitor is not connected.".into()))?;
    let profile = state.settings().active_overlay_profile;
    let mut w = overlays::widgets(&state.db.conn(), &profile)?.into_iter().find(|w| w.kind == kind).ok_or_else(|| crate::error::AppError::Validation("Unknown overlay.".into()))?;
    w.x = Some(m.x + m.width - w.width - 40.0);
    w.y = Some(m.y + 80.0);
    overlays::save_widget(&state.db.conn(), &profile, &w)?;
    if let Some(win) = app.get_webview_window(&overlays::label(&kind)) {
        win.set_position(tauri::LogicalPosition::new(w.x.unwrap_or(0.0), w.y.unwrap_or(0.0)))?;
    }
    emit_overlay_state(&app, &state);
    Ok(())
}

/// Writes pending move/resize geometry (called about once a second) and tells
/// the windows, so the Overlay Manager shows the new position.
pub fn flush_geometry(app: &AppHandle, state: &AppState) {
    let pending: Vec<_> = match state.overlay_geometry.lock() {
        Ok(mut g) => g.drain().collect(),
        Err(_) => return,
    };
    if pending.is_empty() {
        return;
    }
    let profile = state.settings().active_overlay_profile;
    let conn = state.db.conn();
    if let Ok(ws) = overlays::widgets(&conn, &profile) {
        for (kind, (x, y, w, h)) in pending {
            if let Some(mut cur) = ws.iter().find(|c| c.kind == kind).cloned() {
                cur.x = Some(x.round());
                cur.y = Some(y.round());
                cur.width = w.round().clamp(120.0, 2000.0);
                cur.height = h.round().clamp(60.0, 2000.0);
                if let Err(e) = overlays::save_widget(&conn, &profile, &cur) {
                    tracing::warn!(error = %e, "could not save overlay position");
                }
            }
        }
    }
    drop(conn);
    emit_overlay_state(app, state);
}
