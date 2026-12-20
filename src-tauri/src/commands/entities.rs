use super::{changed, logged};
use crate::database::entities::{self as ent, EntityKind, ListFilter};
use crate::error::AppResult;
use crate::state::AppState;
use serde_json::Value;
use tauri::{AppHandle, State};

fn kind_name(k: EntityKind) -> String {
    serde_json::to_value(k).ok().and_then(|v| v.as_str().map(str::to_string)).unwrap_or_default()
}

#[tauri::command]
pub async fn entity_list(state: State<'_, AppState>, kind: EntityKind, filter: Option<ListFilter>) -> AppResult<Value> {
    logged(&state, "entity_list", ent::list_json(&state.db.conn(), kind, &filter.unwrap_or_default()))
}

#[tauri::command]
pub async fn entity_get(state: State<'_, AppState>, kind: EntityKind, id: i64) -> AppResult<Value> {
    logged(&state, "entity_get", ent::get_json(&state.db.conn(), kind, id))
}

#[tauri::command]
pub async fn entity_save(app: AppHandle, state: State<'_, AppState>, kind: EntityKind, record: Value) -> AppResult<Value> {
    let r = logged(&state, "entity_save", ent::save_json(&state.db.conn(), kind, record))?;
    changed(&app, &[&kind_name(kind)]);
    Ok(r)
}

#[tauri::command]
pub async fn entity_save_many(app: AppHandle, state: State<'_, AppState>, kind: EntityKind, records: Vec<Value>) -> AppResult<Vec<Value>> {
    let r = logged(&state, "entity_save_many", ent::save_many_json(&mut state.db.conn(), kind, records))?;
    changed(&app, &[&kind_name(kind)]);
    Ok(r)
}

#[tauri::command]
pub async fn entity_delete(app: AppHandle, state: State<'_, AppState>, kind: EntityKind, id: i64) -> AppResult<()> {
    logged(&state, "entity_delete", ent::delete(&state.db.conn(), kind, id))?;
    changed(&app, &[&kind_name(kind)]);
    Ok(())
}
