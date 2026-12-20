//! Shared application state handed to every command.

use crate::combat::live::LiveCombat;
use crate::database::{Db, StartupReport};
use crate::providers::DataProvider;
use crate::services::settings::AppSettings;
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Mutex, RwLock};
use std::time::Instant;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct ErrorEntry {
    pub at: String,
    pub source: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutStatus {
    pub action: String,
    pub accelerator: String,
    pub enabled: bool,
    pub registered: bool,
    #[ts(optional = nullable)]
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Paths {
    pub data: PathBuf,
    pub logs: PathBuf,
    pub backups: PathBuf,
    pub maps: PathBuf,
}

pub struct AppState {
    pub db: Db,
    pub settings: RwLock<AppSettings>,
    pub live: Mutex<LiveCombat>,
    pub startup: StartupReport,
    pub errors: Mutex<VecDeque<ErrorEntry>>,
    pub overlay_edit: AtomicBool,
    /// Latest overlay geometry from move/resize events, flushed to the
    /// database about once a second (kind -> x, y, w, h in logical pixels).
    pub overlay_geometry: Mutex<HashMap<String, (f64, f64, f64, f64)>>,
    pub shortcut_status: Mutex<Vec<ShortcutStatus>>,
    pub paths: Paths,
    pub providers: Vec<Box<dyn DataProvider>>,
    pub started: Instant,
}

impl AppState {
    pub fn settings(&self) -> AppSettings {
        self.settings.read().map(|s| s.clone()).unwrap_or_default()
    }

    pub fn note_error(&self, source: &str, message: &str) {
        tracing::error!(source, message, "error");
        if let Ok(mut q) = self.errors.lock() {
            if q.len() >= 50 {
                q.pop_front();
            }
            q.push_back(ErrorEntry { at: chrono::Utc::now().to_rfc3339(), source: source.chars().take(80).collect(), message: message.chars().take(1000).collect() });
        }
    }
}
