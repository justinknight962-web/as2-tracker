use super::{changed, logged};
use crate::combat::engine::Confidence;
use crate::combat::import::{self, ImportPreview};
use crate::combat::live::{stats_options, LiveSnapshot};
use crate::combat::store::{self, EncounterDetail, EncounterMeta};
use crate::database::entities::{Encounter as EncounterRow, ListFilter, Record};
use crate::error::{AppError, AppResult};
use crate::security::{check_export_path, check_import_file, MAX_IMPORT_BYTES};
use crate::state::AppState;
use chrono::Utc;
use tauri::{AppHandle, Emitter, State};

fn now_ms() -> i64 {
    Utc::now().timestamp_millis()
}

pub fn emit_snapshot(app: &AppHandle, state: &AppState) {
    let s = state.settings();
    if let Ok(live) = state.live.lock() {
        let _ = app.emit("combat://snapshot", live.snapshot(now_ms(), &s));
    }
}

#[tauri::command]
pub async fn combat_snapshot(state: State<'_, AppState>) -> AppResult<LiveSnapshot> {
    let s = state.settings();
    let live = state.live.lock().map_err(|_| AppError::Unavailable("Combat state is busy.".into()))?;
    Ok(live.snapshot(now_ms(), &s))
}

/// Saves the current encounter (if any), then starts a new one.
#[tauri::command]
pub async fn combat_start(app: AppHandle, state: State<'_, AppState>, name: Option<String>) -> AppResult<()> {
    let s = state.settings();
    {
        let mut live = state.live.lock().map_err(|_| AppError::Unavailable("Combat state is busy.".into()))?;
        if live.save_current(&mut state.db.conn(), &s)?.is_some() {
            changed(&app, &["encounters"]);
        }
        let provider = if live.demo.is_some() { "demo" } else { "manual" };
        live.new_encounter(provider);
        if let Some(n) = name.map(|n| n.trim().chars().take(120).collect::<String>()).filter(|n| !n.is_empty()) {
            live.name = n;
        }
        live.character_id = s.active_character_id;
        live.enc.start();
    }
    emit_snapshot(&app, &state);
    Ok(())
}

#[tauri::command]
pub async fn combat_stop(app: AppHandle, state: State<'_, AppState>) -> AppResult<Option<i64>> {
    let s = state.settings();
    let id = {
        let mut live = state.live.lock().map_err(|_| AppError::Unavailable("Combat state is busy.".into()))?;
        live.enc.end(now_ms());
        live.character_id = s.active_character_id;
        logged(&state, "combat_stop", live.save_current(&mut state.db.conn(), &s))?
    };
    if id.is_some() {
        changed(&app, &["encounters"]);
    }
    emit_snapshot(&app, &state);
    Ok(id)
}

#[tauri::command]
pub async fn combat_pause(app: AppHandle, state: State<'_, AppState>, paused: bool) -> AppResult<bool> {
    let ok = {
        let mut live = state.live.lock().map_err(|_| AppError::Unavailable("Combat state is busy.".into()))?;
        let r = if paused { live.enc.pause(now_ms()) } else { live.enc.resume(now_ms()) };
        live.version += 1;
        r
    };
    emit_snapshot(&app, &state);
    Ok(ok)
}

/// Clears the current encounter. With `save`, it is stored first.
#[tauri::command]
pub async fn combat_reset(app: AppHandle, state: State<'_, AppState>, save: bool) -> AppResult<Option<i64>> {
    let s = state.settings();
    let id = {
        let mut live = state.live.lock().map_err(|_| AppError::Unavailable("Combat state is busy.".into()))?;
        let id = if save { live.save_current(&mut state.db.conn(), &s)? } else { None };
        let provider = if live.demo.is_some() { "demo".to_string() } else { "manual".to_string() };
        live.new_encounter(&provider);
        id
    };
    if id.is_some() {
        changed(&app, &["encounters"]);
    }
    emit_snapshot(&app, &state);
    Ok(id)
}

#[tauri::command]
pub async fn combat_demo(app: AppHandle, state: State<'_, AppState>, enabled: bool) -> AppResult<()> {
    if enabled && !state.settings().demo_mode {
        return Err(AppError::Unavailable("Demo data is turned off. Turn on \"Allow demo data\" in Settings > Data sources.".into()));
    }
    {
        let mut live = state.live.lock().map_err(|_| AppError::Unavailable("Combat state is busy.".into()))?;
        live.set_demo(enabled, now_ms());
        live.character_id = state.settings().active_character_id;
    }
    emit_snapshot(&app, &state);
    Ok(())
}

#[tauri::command]
pub async fn encounter_detail(state: State<'_, AppState>, id: i64) -> AppResult<EncounterDetail> {
    let s = state.settings();
    let personal = { state.live.lock().ok().and_then(|l| l.personal()) };
    logged(&state, "encounter_detail", store::detail(&state.db.conn(), id, &stats_options(&s, None, personal)))
}

#[tauri::command]
pub async fn encounter_events(state: State<'_, AppState>, id: i64, offset: i64, limit: i64) -> AppResult<Vec<crate::combat::engine::CombatEvent>> {
    logged(&state, "encounter_events", store::events_page(&state.db.conn(), id, offset, limit))
}

#[tauri::command]
pub async fn encounters_export(state: State<'_, AppState>, ids: Vec<i64>, path: String, format: String) -> AppResult<usize> {
    let r = (|| {
        if ids.is_empty() || ids.len() > 500 {
            return Err(AppError::Validation("Choose between 1 and 500 encounters.".into()));
        }
        let conn = state.db.conn();
        match format.as_str() {
            "json" => {
                let p = check_export_path(&path, &["json"])?;
                let items = ids.iter().map(|id| store::load(&conn, *id)).collect::<AppResult<Vec<_>>>()?;
                std::fs::write(p, import::to_json(&items)?)?;
                Ok(items.len())
            }
            "csv" => {
                let p = check_export_path(&path, &["csv"])?;
                if ids.len() != 1 {
                    return Err(AppError::Validation("CSV export holds one encounter's events. Choose one encounter, or use JSON.".into()));
                }
                let (_, enc) = store::load(&conn, ids[0])?;
                std::fs::write(p, import::to_csv(&enc)?)?;
                Ok(1)
            }
            "summary-csv" => {
                let p = check_export_path(&path, &["csv"])?;
                let mut w = csv::Writer::from_writer(Vec::new());
                w.write_record(["id", "name", "started_at", "duration_s", "total_damage", "party_dps", "personal_dps", "peak_dps", "crit_rate", "boss", "dungeon", "tags", "provider", "confidence"])?;
                for id in &ids {
                    let e = EncounterRow::get(&conn, *id)?;
                    w.write_record([
                        e.id.unwrap_or(0).to_string(), e.name, e.started_at, (e.duration_ms as f64 / 1000.0).to_string(), e.total_damage.round().to_string(),
                        e.party_dps.round().to_string(), e.personal_dps.round().to_string(), e.peak_dps.round().to_string(),
                        format!("{:.3}", e.crit_rate), e.boss, e.dungeon, e.tags, e.provider, e.confidence,
                    ])?;
                }
                std::fs::write(p, w.into_inner().map_err(|e| AppError::Validation(e.to_string()))?)?;
                Ok(ids.len())
            }
            _ => Err(AppError::Validation("Unknown export format.".into())),
        }
    })();
    logged(&state, "encounters_export", r)
}

#[tauri::command]
pub async fn combat_import_preview(state: State<'_, AppState>, path: String) -> AppResult<ImportPreview> {
    let r = (|| {
        let p = check_import_file(&path, &["json", "csv"], MAX_IMPORT_BYTES)?;
        let (fmt, parsed) = import::parse_file(&p)?;
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("file").to_string();
        Ok(import::preview(&fmt, &name, &parsed))
    })();
    logged(&state, "combat_import_preview", r)
}

#[tauri::command]
pub async fn combat_import_commit(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<Vec<i64>> {
    let s = state.settings();
    let r = (|| {
        let p = check_import_file(&path, &["json", "csv"], MAX_IMPORT_BYTES)?;
        let (fmt, parsed) = import::parse_file(&p)?;
        let mut ids = Vec::new();
        let mut conn = state.db.conn();
        let mut rejected = 0u64;
        for pe in parsed {
            rejected += pe.parse_rejected + pe.encounter.rejected;
            if pe.encounter.is_empty() {
                continue;
            }
            let meta = EncounterMeta {
                name: pe.meta.name.clone(),
                character_id: s.active_character_id,
                build_id: None,
                provider: format!("import-{fmt}"),
                boss: pe.meta.boss.clone(),
                dungeon: pe.meta.dungeon.clone(),
                zone: pe.meta.zone.clone(),
                tags: pe.meta.tags.clone(),
                notes: pe.meta.notes.clone(),
                started_at: pe.meta.started_at.clone(),
            };
            ids.push(store::save(&mut conn, &pe.encounter, &meta, Confidence::Low, &stats_options(&s, None, None))?);
        }
        let file_name = p.file_name().and_then(|n| n.to_str()).unwrap_or("file").to_string();
        conn.execute(
            "INSERT INTO import_history (kind, file_name, rows_ok, rows_rejected) VALUES ('combat', ?1, ?2, ?3)",
            rusqlite::params![file_name, ids.len() as i64, rejected as i64],
        )?;
        if ids.is_empty() {
            return Err(AppError::Validation("The file contained no valid events.".into()));
        }
        Ok(ids)
    })();
    let ids = logged(&state, "combat_import_commit", r)?;
    changed(&app, &["encounters"]);
    Ok(ids)
}

#[tauri::command]
pub async fn combat_apply_retention(app: AppHandle, state: State<'_, AppState>) -> AppResult<usize> {
    let s = state.settings();
    let n = logged(&state, "combat_apply_retention", store::apply_retention(&state.db.conn(), s.combat.retention_days, Utc::now()))?;
    if n > 0 {
        changed(&app, &["encounters"]);
    }
    Ok(n)
}

#[tauri::command]
pub async fn encounters_all_ids(state: State<'_, AppState>) -> AppResult<Vec<i64>> {
    Ok(EncounterRow::list(&state.db.conn(), &ListFilter::default())?.into_iter().filter_map(|e| e.id).collect())
}
