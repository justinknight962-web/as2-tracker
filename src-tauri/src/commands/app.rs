use super::logged;
use crate::database::{schema_version, StartupReport};
use crate::error::{AppError, AppResult};
use crate::notifications::{self, NotificationItem};
use crate::providers::{self, ProviderInfo};
use crate::services::reset::{self, ResetState};
use crate::services::settings::{self, AppSettings};
use crate::state::{AppState, ErrorEntry, ShortcutStatus};
use chrono::Utc;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub os: String,
    pub arch: String,
    pub data_dir: String,
    pub log_dir: String,
    pub debug: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    pub app_version: String,
    pub os: String,
    pub arch: String,
    pub schema_version: i64,
    pub db_path: String,
    pub db_size_bytes: u64,
    pub uptime_s: u64,
    #[ts(optional = nullable)]
    pub memory_bytes: Option<u64>,
    pub providers: Vec<ProviderInfo>,
    pub recent_errors: Vec<ErrorEntry>,
    pub startup: StartupReport,
    pub shortcuts: Vec<ShortcutStatus>,
    pub encounter_count: i64,
    pub combat_event_count: i64,
}

pub fn app_info_of(app: &AppHandle, state: &AppState) -> AppInfo {
    AppInfo {
        name: app.package_info().name.clone(),
        version: app.package_info().version.to_string(),
        os: std::env::consts::OS.into(),
        arch: std::env::consts::ARCH.into(),
        data_dir: state.paths.data.display().to_string(),
        log_dir: state.paths.logs.display().to_string(),
        debug: cfg!(debug_assertions),
    }
}

#[tauri::command]
pub async fn app_info(app: AppHandle, state: State<'_, AppState>) -> AppResult<AppInfo> {
    Ok(app_info_of(&app, &state))
}

/// Resident memory of this process (the main process only; WebView2 runs
/// its own processes, see PERFORMANCE.md).
pub fn memory_bytes() -> Option<u64> {
    #[cfg(target_os = "linux")]
    {
        let s = std::fs::read_to_string("/proc/self/status").ok()?;
        let line = s.lines().find(|l| l.starts_with("VmRSS:"))?;
        let kb: u64 = line.split_whitespace().nth(1)?.parse().ok()?;
        Some(kb * 1024)
    }
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
        use windows_sys::Win32::System::Threading::GetCurrentProcess;
        // SAFETY: the counters struct is plain data sized by `cb`; the handle
        // from GetCurrentProcess is a pseudo-handle that needs no closing.
        unsafe {
            let mut c: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
            let cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
            if K32GetProcessMemoryInfo(GetCurrentProcess(), &mut c, cb) != 0 {
                return Some(c.WorkingSetSize as u64);
            }
            None
        }
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        None
    }
}

pub fn provider_list(state: &AppState) -> Vec<ProviderInfo> {
    let (running, last) = state.live.lock().map(|l| (l.demo.is_some(), l.last_event_at.clone())).unwrap_or((false, None));
    providers::list(vec![providers::demo_info(running, last)], &state.providers)
}

#[tauri::command]
pub async fn diagnostics(state: State<'_, AppState>) -> AppResult<Diagnostics> {
    let conn = state.db.conn();
    let count = |sql: &str| conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap_or(0);
    let d = Diagnostics {
        app_version: env!("CARGO_PKG_VERSION").into(),
        os: std::env::consts::OS.into(),
        arch: std::env::consts::ARCH.into(),
        schema_version: schema_version(&conn)?,
        db_path: state.db.path.display().to_string(),
        db_size_bytes: std::fs::metadata(&state.db.path).map(|m| m.len()).unwrap_or(0),
        uptime_s: state.started.elapsed().as_secs(),
        memory_bytes: memory_bytes(),
        providers: vec![],
        recent_errors: state.errors.lock().map(|q| q.iter().rev().cloned().collect()).unwrap_or_default(),
        startup: state.startup.clone(),
        shortcuts: state.shortcut_status.lock().map(|s| s.clone()).unwrap_or_default(),
        encounter_count: count("SELECT count(*) FROM encounters"),
        combat_event_count: count("SELECT count(*) FROM combat_events"),
    };
    drop(conn);
    Ok(Diagnostics { providers: provider_list(&state), ..d })
}

#[tauri::command]
pub async fn log_frontend_error(state: State<'_, AppState>, source: String, message: String) -> AppResult<()> {
    state.note_error(&format!("ui:{source}"), &message);
    Ok(())
}

#[tauri::command]
pub async fn providers_list(state: State<'_, AppState>) -> AppResult<Vec<ProviderInfo>> {
    Ok(provider_list(&state))
}

#[tauri::command]
pub async fn settings_get(state: State<'_, AppState>) -> AppResult<AppSettings> {
    Ok(state.settings())
}

pub fn store_settings(app: &AppHandle, state: &AppState, s: AppSettings) -> AppResult<AppSettings> {
    let before = state.settings();
    settings::save(&state.db.conn(), &s)?;
    if let Ok(mut w) = state.settings.write() {
        *w = s.clone();
    }
    if before.shortcuts != s.shortcuts || before.shortcuts_enabled != s.shortcuts_enabled {
        let st = crate::shortcuts::apply(app, &s);
        if let Ok(mut g) = state.shortcut_status.lock() {
            *g = st;
        }
    }
    let _ = app.emit("settings://changed", &s);
    Ok(s)
}

#[tauri::command]
pub async fn settings_save(app: AppHandle, state: State<'_, AppState>, settings: AppSettings) -> AppResult<AppSettings> {
    let r = store_settings(&app, &state, settings);
    logged(&state, "settings_save", r)
}

/// Restores default settings. Keeps the onboarding flag and the active
/// character; does not touch any tracked data.
#[tauri::command]
pub async fn settings_reset(app: AppHandle, state: State<'_, AppState>) -> AppResult<AppSettings> {
    let cur = state.settings();
    let fresh = AppSettings { onboarded: cur.onboarded, active_character_id: cur.active_character_id, ..AppSettings::default() };
    store_settings(&app, &state, fresh)
}

#[tauri::command]
pub async fn reset_state(state: State<'_, AppState>) -> AppResult<ResetState> {
    reset::state(Utc::now(), &state.settings().reset)
}

#[tauri::command]
pub async fn reset_from_countdown(minutes: i64, time_zone: String) -> AppResult<String> {
    reset::daily_time_from_countdown(Utc::now(), minutes, &time_zone)
}

#[tauri::command]
pub async fn time_zones() -> AppResult<Vec<String>> {
    Ok(chrono_tz::TZ_VARIANTS.iter().map(|t| t.name().to_string()).collect())
}

#[tauri::command]
pub async fn notifications_list(state: State<'_, AppState>, limit: i64) -> AppResult<Vec<NotificationItem>> {
    notifications::list(&state.db.conn(), limit)
}

#[tauri::command]
pub async fn notifications_mark_read(app: AppHandle, state: State<'_, AppState>, id: Option<i64>) -> AppResult<()> {
    match id {
        Some(i) => state.db.conn().execute("UPDATE notifications SET read = 1 WHERE id = ?1", [i])?,
        None => state.db.conn().execute("UPDATE notifications SET read = 1", [])?,
    };
    let _ = app.emit("notifications://changed", ());
    Ok(())
}

#[tauri::command]
pub async fn notifications_clear(app: AppHandle, state: State<'_, AppState>) -> AppResult<usize> {
    // Rows are hidden, not deleted, so their dedupe keys still stop repeats.
    // Rows older than 90 days are pruned (their keys refer to past events).
    let conn = state.db.conn();
    let n = conn.execute("UPDATE notifications SET cleared = 1, read = 1 WHERE cleared = 0", [])?;
    conn.execute("DELETE FROM notifications WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 days')", [])?;
    drop(conn);
    let _ = app.emit("notifications://changed", ());
    Ok(n)
}

/// Stores a notification and shows it on the desktop unless do-not-disturb
/// is on. Returns false when it was a duplicate.
pub fn deliver(app: &AppHandle, state: &AppState, category: &str, title: &str, body: &str, key: &str) -> AppResult<bool> {
    let s = state.settings();
    let id = notifications::record(&state.db.conn(), category, title, body, key)?;
    let Some(id) = id else { return Ok(false) };
    if s.notifications.desktop && !s.notifications.do_not_disturb {
        match app.notification().builder().title(title).body(body).show() {
            Ok(()) => {
                let _ = notifications::mark_delivered(&state.db.conn(), id);
            }
            Err(e) => state.note_error("notification", &e.to_string()),
        }
    }
    let _ = app.emit("notifications://new", serde_json::json!({ "id": id, "category": category, "title": title, "body": body, "sound": s.notifications.sound && !s.notifications.do_not_disturb }));
    Ok(true)
}

#[tauri::command]
pub async fn notify_event(app: AppHandle, state: State<'_, AppState>, category: String, title: String, body: String, key: String) -> AppResult<bool> {
    let s = state.settings();
    let allowed = match category.as_str() {
        "farmingGoal" => s.notifications.farming_goals,
        "collection" => s.notifications.collections,
        "system" => true,
        _ => return Err(AppError::Validation("This category is sent by the app itself.".into())),
    };
    if !allowed {
        return Ok(false);
    }
    deliver(&app, &state, &category, &title, &body, &key)
}

#[tauri::command]
pub async fn notification_test(app: AppHandle, state: State<'_, AppState>) -> AppResult<bool> {
    let key = format!("test:{}", Utc::now().timestamp_millis());
    deliver(&app, &state, "system", "AS2 Tracker test notification", "Notifications are working.", &key)
}

#[tauri::command]
pub async fn shortcuts_status(state: State<'_, AppState>) -> AppResult<Vec<ShortcutStatus>> {
    Ok(state.shortcut_status.lock().map(|s| s.clone()).unwrap_or_default())
}

#[tauri::command]
pub async fn open_external(app: AppHandle, url: String) -> AppResult<()> {
    crate::security::check_https_url(&url)?;
    if url.trim().is_empty() {
        return Err(AppError::Validation("No link to open.".into()));
    }
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_url(url, None::<&str>).map_err(|e| AppError::Unavailable(e.to_string()))
}

#[tauri::command]
pub async fn show_main(app: AppHandle) -> AppResult<()> {
    if let Some(w) = app.get_webview_window("main") {
        w.unminimize()?;
        w.show()?;
        w.set_focus()?;
    }
    Ok(())
}
