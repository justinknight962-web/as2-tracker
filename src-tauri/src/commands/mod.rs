//! Tauri commands. Each is a thin wrapper: validate input, call a service,
//! log failures, return a typed result. Errors serialise to `{kind, message}`.

pub mod app;
pub mod combat;
pub mod data;
pub mod entities;
pub mod overlays;
pub mod tasks;

use crate::error::AppResult;
use crate::state::AppState;
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use ts_rs::TS;

/// Sent to every window when stored data changes, so overlays and other
/// views refresh their queries.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct DataChanged {
    pub kinds: Vec<String>,
}

pub fn changed(app: &AppHandle, kinds: &[&str]) {
    let _ = app.emit("data://changed", DataChanged { kinds: kinds.iter().map(|k| k.to_string()).collect() });
}

/// Records failures in the diagnostics error list before returning them.
pub fn logged<T>(state: &AppState, source: &str, r: AppResult<T>) -> AppResult<T> {
    if let Err(e) = &r {
        if !matches!(e, crate::error::AppError::Validation(_)) {
            state.note_error(source, &e.to_string());
        }
    }
    r
}
