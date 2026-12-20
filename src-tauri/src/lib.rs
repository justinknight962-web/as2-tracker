//! AS2 Tracker desktop backend.
//!
//! Unofficial, local-first companion for AION 2. It never reads game memory,
//! never captures network traffic, never injects into the game and never sends
//! input to it. See docs/SECURITY.md.

pub mod combat;
pub mod commands;
pub mod database;
pub mod error;
pub mod notifications;
pub mod overlays;
pub mod providers;
pub mod security;
pub mod services;
pub mod shortcuts;
pub mod state;

use crate::database::Db;
use crate::state::{AppState, Paths};
use std::collections::{HashMap, VecDeque};
use std::sync::atomic::AtomicBool;
use std::sync::{Mutex, OnceLock, RwLock};
use std::time::{Duration, Instant};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_global_shortcut::ShortcutState;

static LOG_GUARD: OnceLock<tracing_appender::non_blocking::WorkerGuard> = OnceLock::new();

fn init_logging(dir: &std::path::Path) {
    use tracing_subscriber::{fmt, layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};
    let _ = std::fs::create_dir_all(dir);
    let appender = tracing_appender::rolling::Builder::new()
        .rotation(tracing_appender::rolling::Rotation::DAILY)
        .filename_prefix("as2-tracker")
        .filename_suffix("log")
        .max_log_files(7)
        .build(dir);
    let filter = EnvFilter::try_from_env("AS2_TRACKER_LOG").unwrap_or_else(|_| EnvFilter::new("info"));
    match appender {
        Ok(a) => {
            let (nb, guard) = tracing_appender::non_blocking(a);
            let _ = LOG_GUARD.set(guard);
            let _ = tracing_subscriber::registry()
                .with(filter)
                .with(fmt::layer().with_writer(nb).with_ansi(false).with_target(false))
                .with(fmt::layer().with_writer(std::io::stderr).with_target(false))
                .try_init();
        }
        Err(_) => {
            let _ = tracing_subscriber::registry().with(filter).with(fmt::layer().with_writer(std::io::stderr)).try_init();
        }
    }
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Feeds the live meter and broadcasts snapshots to the main window and overlays.
fn spawn_combat_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut last_version = u64::MAX;
        let mut last_emit = Instant::now();
        loop {
            let s = app.state::<AppState>().settings();
            tokio::time::sleep(Duration::from_millis(s.refresh_ms())).await;
            let state = app.state::<AppState>();
            let mut saved = false;
            let snapshot = match state.live.lock() {
                Ok(mut live) => {
                    let ended = live.tick(now_ms(), &s);
                    if ended && s.combat.auto_save {
                        live.character_id = s.active_character_id;
                        match live.save_current(&mut state.db.conn(), &s) {
                            Ok(id) => saved = id.is_some(),
                            Err(e) => state.note_error("combat autosave", &e.to_string()),
                        }
                    }
                    let active = live.enc.state() == crate::combat::engine::EncounterState::Active;
                    if live.version != last_version || (active && last_emit.elapsed() >= Duration::from_secs(1)) {
                        last_version = live.version;
                        Some(live.snapshot(now_ms(), &s))
                    } else {
                        None
                    }
                }
                Err(_) => None,
            };
            if saved {
                commands::changed(&app, &["encounters"]);
            }
            if let Some(snap) = snapshot {
                last_emit = Instant::now();
                let _ = app.emit("combat://snapshot", snap);
            }
        }
    });
}

/// Saves overlay geometry and sends due reminders.
fn spawn_housekeeping(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut ticks: u64 = 0;
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            ticks += 1;
            let state = app.state::<AppState>();
            commands::overlays::flush_geometry(&app, &state);
            if ticks % 30 == 5 {
                let s = state.settings();
                let due = notifications::due(&state.db.conn(), chrono::Utc::now(), &s);
                match due {
                    Ok(list) => {
                        for p in list {
                            if let Err(e) = commands::app::deliver(&app, &state, p.category, &p.title, &p.body, &p.key) {
                                state.note_error("notifications", &e.to_string());
                            }
                        }
                    }
                    Err(e) => state.note_error("notifications", &e.to_string()),
                }
            }
        }
    });
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show AS2 Tracker", true, None::<&str>)?;
    let dps = MenuItem::with_id(app, "dps", "Show/hide DPS overlay", true, None::<&str>)?;
    let edit = CheckMenuItem::with_id(app, "edit", "Overlay edit mode", true, false, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "Hide/show all overlays", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&show, &dps, &edit, &hide, &sep, &quit])?;
    let mut tb = TrayIconBuilder::with_id("main").tooltip("AS2 Tracker").menu(&menu).show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        tb = tb.icon(icon.clone());
    }
    tb.on_menu_event(move |app, ev| match ev.id().as_ref() {
        "show" => show_main(app),
        "dps" => shortcuts::run_action(app, "toggleDps"),
        "edit" => shortcuts::run_action(app, "toggleEdit"),
        "hide" => shortcuts::run_action(app, "hideAll"),
        "quit" => app.exit(0),
        _ => {}
    })
    .on_tray_icon_event(|tray, ev| {
        if let tauri::tray::TrayIconEvent::DoubleClick { .. } = ev {
            show_main(tray.app_handle());
        }
    })
    .build(app)?;
    Ok(())
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle().clone();
    let data = app.path().app_data_dir()?;
    let logs = app.path().app_log_dir()?;
    init_logging(&logs);
    tracing::info!(version = env!("CARGO_PKG_VERSION"), "AS2 Tracker starting");
    let paths = Paths { backups: data.join("backups"), maps: data.join("maps"), data: data.clone(), logs };
    const DB_FILE: &str = "as2-tracker.db";
    match services::legacy::copy_legacy_data(&data, DB_FILE) {
        Ok(Some(from)) => tracing::info!(from = %from.display(), "copied data from the earlier AION Nexus folder"),
        Ok(None) => {}
        Err(e) => tracing::warn!(error = %e, "could not copy data from the earlier AION Nexus folder"),
    }
    let (db, startup) = match Db::open(&data.join(DB_FILE), &paths.backups) {
        Ok(v) => v,
        Err(e) => {
            tracing::error!(error = %e, "could not open database");
            use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
            let h = handle.clone();
            handle
                .dialog()
                .message(format!("AS2 Tracker could not open its database.\n\n{e}\n\nYour data folder: {}", data.display()))
                .title("AS2 Tracker")
                .kind(MessageDialogKind::Error)
                .show(move |_| h.exit(1));
            return Ok(());
        }
    };
    for w in &startup.warnings {
        tracing::warn!("{w}");
    }
    let settings = services::settings::load(&db.conn())?;
    if settings.auto_backup {
        if let Err(e) = db.auto_backup(settings.backups_to_keep as usize) {
            tracing::warn!(error = %e, "automatic backup failed");
        }
    }
    if let Err(e) = combat::store::apply_retention(&db.conn(), settings.combat.retention_days, chrono::Utc::now()) {
        tracing::warn!(error = %e, "retention cleanup failed");
    }
    let mut live = combat::live::LiveCombat::default();
    live.character_id = settings.active_character_id;
    app.manage(AppState {
        db,
        settings: RwLock::new(settings.clone()),
        live: Mutex::new(live),
        startup,
        errors: Mutex::new(VecDeque::new()),
        overlay_edit: AtomicBool::new(false),
        overlay_geometry: Mutex::new(HashMap::new()),
        shortcut_status: Mutex::new(Vec::new()),
        paths,
        providers: providers::builtin(),
        started: Instant::now(),
    });
    let state = app.state::<AppState>();
    let st = shortcuts::apply(&handle, &settings);
    if let Ok(mut g) = state.shortcut_status.lock() {
        *g = st;
    }
    if let Err(e) = build_tray(&handle) {
        state.note_error("tray", &e.to_string());
    }
    if let Err(e) = commands::overlays::restore(&handle, &state) {
        state.note_error("overlay", &e.to_string());
    }
    spawn_combat_loop(handle.clone());
    spawn_housekeeping(handle);
    Ok(())
}

fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    let label = window.label().to_string();
    let app = window.app_handle();
    match event {
        WindowEvent::CloseRequested { api, .. } if label == "main" => {
            let close_to_tray = app.try_state::<AppState>().map(|s| s.settings().close_to_tray).unwrap_or(false);
            if close_to_tray {
                api.prevent_close();
                let _ = window.hide();
            } else {
                app.exit(0);
            }
        }
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            if let (Some(kind), Some(state)) = (overlays::kind_of(&label), app.try_state::<AppState>()) {
                let scale = window.scale_factor().unwrap_or(1.0);
                if let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size()) {
                    let p = pos.to_logical::<f64>(scale);
                    let z = size.to_logical::<f64>(scale);
                    if z.width >= 1.0 && z.height >= 1.0 {
                        if let Ok(mut g) = state.overlay_geometry.lock() {
                            g.insert(kind.to_string(), (p.x, p.y, z.width, z.height));
                        }
                    }
                }
            }
        }
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if let Some(state) = app.try_state::<AppState>() {
                        if let Some(action) = shortcuts::action_for(&state.settings(), shortcut) {
                            shortcuts::run_action(app, &action);
                        }
                    }
                })
                .build(),
        )
        .setup(setup)
        .on_window_event(on_window_event)
        .invoke_handler(tauri::generate_handler![
            commands::app::app_info,
            commands::app::diagnostics,
            commands::app::log_frontend_error,
            commands::app::providers_list,
            commands::app::settings_get,
            commands::app::settings_save,
            commands::app::settings_reset,
            commands::app::reset_state,
            commands::app::reset_from_countdown,
            commands::app::time_zones,
            commands::app::notifications_list,
            commands::app::notifications_mark_read,
            commands::app::notifications_clear,
            commands::app::notify_event,
            commands::app::notification_test,
            commands::app::shortcuts_status,
            commands::app::open_external,
            commands::app::show_main,
            commands::entities::entity_list,
            commands::entities::entity_get,
            commands::entities::entity_save,
            commands::entities::entity_save_many,
            commands::entities::entity_delete,
            commands::tasks::tasks_board,
            commands::tasks::tasks_set_count,
            commands::tasks::tasks_reset,
            commands::tasks::tasks_overview,
            commands::tasks::tasks_history,
            commands::combat::combat_snapshot,
            commands::combat::combat_start,
            commands::combat::combat_stop,
            commands::combat::combat_pause,
            commands::combat::combat_reset,
            commands::combat::combat_demo,
            commands::combat::encounter_detail,
            commands::combat::encounter_events,
            commands::combat::encounters_export,
            commands::combat::combat_import_preview,
            commands::combat::combat_import_commit,
            commands::combat::combat_apply_retention,
            commands::combat::encounters_all_ids,
            commands::overlays::overlay_state,
            commands::overlays::overlay_profiles,
            commands::overlays::overlay_save_widget,
            commands::overlays::overlay_toggle,
            commands::overlays::overlay_apply_profile,
            commands::overlays::overlay_create_profile,
            commands::overlays::overlay_delete_profile,
            commands::overlays::overlay_reset_profile,
            commands::overlays::overlay_set_edit,
            commands::overlays::overlay_hide_all,
            commands::overlays::overlay_monitors,
            commands::overlays::overlay_move_to_monitor,
            commands::data::backup_now,
            commands::data::backups_list,
            commands::data::backup_restore,
            commands::data::data_export,
            commands::data::data_import_preview,
            commands::data::data_import_commit,
            commands::data::settings_export,
            commands::data::settings_import,
            commands::data::character_export,
            commands::data::character_import,
            commands::data::build_export,
            commands::data::build_import,
            commands::data::market_import_csv,
            commands::data::farming_export_csv,
            commands::data::map_import_image,
            commands::data::map_image_path,
            commands::data::logs_export,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AS2 Tracker");
}
