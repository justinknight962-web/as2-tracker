use super::{changed, logged};
use crate::database::entities::{FarmingSession, ListFilter, Record};
use crate::error::{AppError, AppResult};
use crate::security::{check_export_path, check_import_file, safe_file_name, MAX_IMAGE_BYTES, MAX_IMPORT_BYTES};
use crate::services::backup::{self, BackupPreview, BuildFile, CharacterFile, SETTINGS_FORMAT};
use crate::services::settings::AppSettings;
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "camelCase")]
pub struct CsvImportResult {
    pub imported: i64,
    pub errors: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsFile {
    format: String,
    settings: AppSettings,
}

fn read_text(path: &str, exts: &[&str]) -> AppResult<String> {
    let p = check_import_file(path, exts, MAX_IMPORT_BYTES)?;
    let bytes = std::fs::read(p)?;
    let s = String::from_utf8(bytes).map_err(|_| AppError::Validation("The file is not UTF-8 text.".into()))?;
    Ok(s.trim_start_matches('\u{feff}').to_string())
}

#[tauri::command]
pub async fn backup_now(state: State<'_, AppState>) -> AppResult<String> {
    let r = state.db.backup("manual").map(|p| p.display().to_string());
    logged(&state, "backup_now", r)
}

#[tauri::command]
pub async fn backups_list(state: State<'_, AppState>) -> AppResult<Vec<BackupInfo>> {
    Ok(crate::database::list_backups(&state.paths.backups, "")
        .into_iter()
        .map(|(p, m)| BackupInfo {
            name: p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
            size_bytes: std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0),
            modified: chrono::DateTime::<chrono::Utc>::from(m).to_rfc3339(),
            path: p.display().to_string(),
        })
        .collect())
}

/// Restores a backup file (from the backups folder or one the user picked).
#[tauri::command]
pub async fn backup_restore(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<String> {
    let r = (|| {
        let p = check_import_file(&path, &["db"], 4 * 1024 * 1024 * 1024)?;
        state.db.restore(&p).map(|safety| safety.display().to_string())
    })();
    let safety = logged(&state, "backup_restore", r)?;
    let s = crate::services::settings::load(&state.db.conn())?;
    if let Ok(mut w) = state.settings.write() {
        *w = s;
    }
    changed(&app, &["*"]);
    Ok(safety)
}

#[tauri::command]
pub async fn data_export(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<()> {
    let r = (|| {
        let p = check_export_path(&path, &["json"])?;
        let f = backup::export_all(&state.db.conn(), &app.package_info().version.to_string())?;
        std::fs::write(p, serde_json::to_vec_pretty(&f)?)?;
        Ok(())
    })();
    logged(&state, "data_export", r)
}

#[tauri::command]
pub async fn data_import_preview(state: State<'_, AppState>, path: String) -> AppResult<BackupPreview> {
    let r = (|| {
        let f = backup::parse_backup(&read_text(&path, &["json"])?)?;
        backup::preview(&state.db.conn(), &f)
    })();
    logged(&state, "data_import_preview", r)
}

/// Replaces all data with the file. A database backup is written first.
#[tauri::command]
pub async fn data_import_commit(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<i64> {
    let r = (|| {
        let f = backup::parse_backup(&read_text(&path, &["json"])?)?;
        state.db.backup("before-import")?;
        let n = backup::import_replace(&mut state.db.conn(), &f)?;
        let s = crate::services::settings::load(&state.db.conn())?;
        if let Ok(mut w) = state.settings.write() {
            *w = s;
        }
        Ok(n)
    })();
    let n = logged(&state, "data_import_commit", r)?;
    changed(&app, &["*"]);
    Ok(n)
}

#[tauri::command]
pub async fn settings_export(state: State<'_, AppState>, path: String) -> AppResult<()> {
    let p = check_export_path(&path, &["json"])?;
    let f = SettingsFile { format: SETTINGS_FORMAT.into(), settings: state.settings() };
    std::fs::write(p, serde_json::to_vec_pretty(&f)?)?;
    Ok(())
}

#[tauri::command]
pub async fn settings_import(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<AppSettings> {
    let r = (|| {
        let f: SettingsFile = serde_json::from_str(&read_text(&path, &["json"])?).map_err(|e| AppError::Validation(format!("Not an AS2 Tracker settings file: {e}")))?;
        if !crate::services::legacy::format_ok(&f.format, SETTINGS_FORMAT) {
            return Err(AppError::Validation("Not an AS2 Tracker settings file.".into()));
        }
        let cur = state.settings();
        // Character ids differ between installs; keep this install's choice.
        let s = AppSettings { active_character_id: cur.active_character_id, onboarded: true, ..f.settings };
        super::app::store_settings(&app, &state, s)
    })();
    logged(&state, "settings_import", r)
}

#[tauri::command]
pub async fn character_export(state: State<'_, AppState>, id: i64, path: String) -> AppResult<()> {
    let r = (|| {
        let p = check_export_path(&path, &["json"])?;
        std::fs::write(p, serde_json::to_vec_pretty(&backup::export_character(&state.db.conn(), id)?)?)?;
        Ok(())
    })();
    logged(&state, "character_export", r)
}

#[tauri::command]
pub async fn character_import(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<i64> {
    let r = (|| {
        let f: CharacterFile = serde_json::from_str(&read_text(&path, &["json"])?).map_err(|e| AppError::Validation(format!("Not an AS2 Tracker character file: {e}")))?;
        backup::import_character(&mut state.db.conn(), f)
    })();
    let id = logged(&state, "character_import", r)?;
    changed(&app, &["characters", "builds", "buildItems", "quests", "questObjectives", "characterStats"]);
    Ok(id)
}

#[tauri::command]
pub async fn build_export(state: State<'_, AppState>, id: i64, path: String) -> AppResult<()> {
    let p = check_export_path(&path, &["json"])?;
    std::fs::write(p, serde_json::to_vec_pretty(&backup::export_build(&state.db.conn(), id)?)?)?;
    Ok(())
}

#[tauri::command]
pub async fn build_import(app: AppHandle, state: State<'_, AppState>, path: String, character_id: Option<i64>) -> AppResult<i64> {
    let r = (|| {
        let f: BuildFile = serde_json::from_str(&read_text(&path, &["json"])?).map_err(|e| AppError::Validation(format!("Not an AS2 Tracker build file: {e}")))?;
        let conn = state.db.conn();
        backup::import_build(&conn, f, character_id)
    })();
    let id = logged(&state, "build_import", r)?;
    changed(&app, &["builds", "buildItems"]);
    Ok(id)
}

#[tauri::command]
pub async fn market_import_csv(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<CsvImportResult> {
    let r = (|| {
        let text = read_text(&path, &["csv"])?;
        let (imported, errors) = backup::import_market_csv(&mut state.db.conn(), &text)?;
        Ok(CsvImportResult { imported, errors })
    })();
    let res = logged(&state, "market_import_csv", r)?;
    changed(&app, &["marketItems", "marketPrices"]);
    Ok(res)
}

#[tauri::command]
pub async fn farming_export_csv(state: State<'_, AppState>, path: String) -> AppResult<usize> {
    let p = check_export_path(&path, &["csv"])?;
    let rows = FarmingSession::list(&state.db.conn(), &ListFilter::default())?;
    let mut w = csv::Writer::from_writer(Vec::new());
    w.write_record(["id", "character_id", "location", "activity", "started_at", "ended_at", "paused_ms", "kina_start", "kina_end", "item_sales", "unsold_value", "exp_gained", "notes"])?;
    for s in &rows {
        w.write_record([
            s.id.unwrap_or(0).to_string(), s.character_id.map(|c| c.to_string()).unwrap_or_default(), s.location.clone(), s.activity.clone(),
            s.started_at.clone(), s.ended_at.clone().unwrap_or_default(), s.paused_ms.to_string(), s.kina_start.to_string(),
            s.kina_end.map(|k| k.to_string()).unwrap_or_default(), s.item_sales.to_string(), s.unsold_value.to_string(), s.exp_gained.to_string(), s.notes.clone(),
        ])?;
    }
    std::fs::write(p, w.into_inner().map_err(|e| AppError::Validation(e.to_string()))?)?;
    Ok(rows.len())
}

/// Copies a map image the user chose into the app's maps folder.
#[tauri::command]
pub async fn map_import_image(state: State<'_, AppState>, path: String) -> AppResult<String> {
    let r = (|| {
        let src = check_import_file(&path, &["png", "jpg", "jpeg", "webp"], MAX_IMAGE_BYTES)?;
        let head = {
            use std::io::Read;
            let mut f = std::fs::File::open(&src)?;
            let mut b = [0u8; 12];
            let n = f.read(&mut b)?;
            b[..n].to_vec()
        };
        let ext = if head.starts_with(&[0x89, b'P', b'N', b'G']) {
            "png"
        } else if head.starts_with(&[0xFF, 0xD8, 0xFF]) {
            "jpg"
        } else if head.len() >= 12 && &head[0..4] == b"RIFF" && &head[8..12] == b"WEBP" {
            "webp"
        } else {
            return Err(AppError::Validation("That file is not a PNG, JPEG or WebP image.".into()));
        };
        std::fs::create_dir_all(&state.paths.maps)?;
        let name = safe_file_name(&format!("map-{}.{ext}", chrono::Utc::now().format("%Y%m%d%H%M%S%3f")))?;
        std::fs::copy(&src, state.paths.maps.join(&name))?;
        Ok(name)
    })();
    logged(&state, "map_import_image", r)
}

#[tauri::command]
pub async fn map_image_path(state: State<'_, AppState>, file: String) -> AppResult<String> {
    let name = safe_file_name(&file)?;
    let p = state.paths.maps.join(name);
    if !p.is_file() {
        return Err(AppError::NotFound("That map image is missing from the maps folder.".into()));
    }
    Ok(p.display().to_string())
}

#[tauri::command]
pub async fn logs_export(state: State<'_, AppState>, path: String) -> AppResult<usize> {
    let p = check_export_path(&path, &["txt", "log"])?;
    let mut files: Vec<_> = std::fs::read_dir(&state.paths.logs)?.flatten().map(|e| e.path()).filter(|p| p.is_file()).collect();
    files.sort();
    let mut out = String::new();
    for f in files.iter().rev().take(3).rev() {
        out.push_str(&format!("===== {} =====\n", f.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()));
        out.push_str(&std::fs::read_to_string(f).unwrap_or_default());
    }
    std::fs::write(p, out)?;
    Ok(files.len().min(3))
}
