//! App-only global shortcuts. They show/hide AS2 Tracker windows and control
//! the meter. They never send keys or clicks to the game or any other app.

use crate::services::settings::AppSettings;
use crate::state::{AppState, ShortcutStatus};
use std::collections::HashMap;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

pub const ACTIONS: [&str; 7] = ["toggleDps", "toggleQuests", "toggleFarming", "toggleMap", "toggleEdit", "resetCombat", "hideAll"];

/// Checks bindings for unknown actions, unparsable keys and duplicates.
/// Pure: used before registering and in tests.
pub fn check(s: &AppSettings) -> Vec<ShortcutStatus> {
    let mut seen: HashMap<u32, String> = HashMap::new();
    s.shortcuts
        .iter()
        .map(|b| {
            let mut st = ShortcutStatus { action: b.action.clone(), accelerator: b.accelerator.clone(), enabled: b.enabled && s.shortcuts_enabled, registered: false, error: None };
            if !ACTIONS.contains(&b.action.as_str()) {
                st.error = Some("Unknown action.".into());
            } else if st.enabled {
                match b.accelerator.parse::<Shortcut>() {
                    Err(_) => st.error = Some("These keys are not a valid shortcut.".into()),
                    Ok(sc) => {
                        if let Some(other) = seen.get(&sc.id()) {
                            st.error = Some(format!("Same keys as '{other}'."));
                        } else {
                            seen.insert(sc.id(), b.action.clone());
                        }
                    }
                }
            }
            st
        })
        .collect()
}

pub fn apply(app: &AppHandle, s: &AppSettings) -> Vec<ShortcutStatus> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut out = check(s);
    for st in out.iter_mut().filter(|st| st.enabled && st.error.is_none()) {
        if let Ok(sc) = st.accelerator.parse::<Shortcut>() {
            match gs.register(sc) {
                Ok(()) => st.registered = true,
                Err(e) => st.error = Some(format!("Could not register (another program may use these keys): {e}")),
            }
        }
    }
    out
}

pub fn action_for(s: &AppSettings, pressed: &Shortcut) -> Option<String> {
    s.shortcuts.iter().filter(|b| b.enabled && s.shortcuts_enabled).find(|b| b.accelerator.parse::<Shortcut>().map(|sc| sc.id() == pressed.id()).unwrap_or(false)).map(|b| b.action.clone())
}

pub fn run_action(app: &AppHandle, action: &str) {
    let state = app.state::<AppState>();
    let r = match action {
        "toggleDps" => crate::commands::overlays::toggle(app, &state, "dps", None).map(|_| ()),
        "toggleQuests" => crate::commands::overlays::toggle(app, &state, "quests", None).map(|_| ()),
        "toggleFarming" => crate::commands::overlays::toggle(app, &state, "farming", None).map(|_| ()),
        "toggleEdit" => {
            let on = !state.overlay_edit.load(std::sync::atomic::Ordering::Relaxed);
            crate::commands::overlays::set_edit(app, &state, on)
        }
        "hideAll" => crate::commands::overlays::hide_all(app, &state),
        "toggleMap" => {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            let _ = app.emit("app://navigate", "map");
            Ok(())
        }
        "resetCombat" => {
            // Never discards: the current encounter is saved first.
            let s = state.settings();
            let r = state.live.lock().map_err(|_| crate::error::AppError::Unavailable("busy".into())).and_then(|mut live| {
                let saved = live.save_current(&mut state.db.conn(), &s)?;
                let provider = if live.demo.is_some() { "demo".to_string() } else { "manual".to_string() };
                live.new_encounter(&provider);
                Ok(saved)
            });
            if let Ok(Some(_)) = r {
                crate::commands::changed(app, &["encounters"]);
            }
            crate::commands::combat::emit_snapshot(app, &state);
            r.map(|_| ())
        }
        _ => Ok(()),
    };
    if let Err(e) = r {
        state.note_error("shortcut", &e.to_string());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::settings::ShortcutBinding;

    #[test]
    fn conflicts_and_bad_keys_are_reported() {
        let mut s = AppSettings::default();
        assert!(check(&s).iter().all(|st| st.error.is_none()), "defaults have no conflicts");
        s.shortcuts.push(ShortcutBinding { action: "hideAll".into(), accelerator: "CommandOrControl+Shift+D".into(), enabled: true });
        s.shortcuts.push(ShortcutBinding { action: "toggleMap".into(), accelerator: "Ctrl+Banana".into(), enabled: true });
        s.shortcuts.push(ShortcutBinding { action: "launchRockets".into(), accelerator: "F9".into(), enabled: true });
        let st = check(&s);
        assert!(st[7].error.as_deref().unwrap_or("").contains("toggleDps"));
        assert!(st[8].error.is_some());
        assert!(st[9].error.as_deref() == Some("Unknown action."));
        s.shortcuts_enabled = false;
        assert!(check(&s).iter().all(|st| !st.enabled));
    }

    #[test]
    fn pressed_keys_map_to_actions() {
        let s = AppSettings::default();
        let pressed: Shortcut = "CommandOrControl+Shift+H".parse().unwrap();
        assert_eq!(action_for(&s, &pressed).as_deref(), Some("hideAll"));
        let other: Shortcut = "Alt+F4".parse().unwrap();
        assert_eq!(action_for(&s, &other), None);
    }
}
