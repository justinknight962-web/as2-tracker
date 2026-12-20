use super::{changed, logged};
use crate::error::AppResult;
use crate::services::tasks::{self, CharacterProgress, TaskBoardRow, TaskHistoryRow};
use crate::state::AppState;
use chrono::Utc;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn tasks_board(state: State<'_, AppState>, character_id: i64) -> AppResult<Vec<TaskBoardRow>> {
    let s = state.settings();
    logged(&state, "tasks_board", tasks::board(&state.db.conn(), character_id, Utc::now(), &s.reset))
}

#[tauri::command]
pub async fn tasks_set_count(app: AppHandle, state: State<'_, AppState>, task_id: i64, character_id: i64, count: i64) -> AppResult<TaskBoardRow> {
    let s = state.settings();
    let r = logged(&state, "tasks_set_count", tasks::set_count(&state.db.conn(), task_id, character_id, count, Utc::now(), &s.reset))?;
    changed(&app, &["taskProgress"]);
    Ok(r)
}

#[tauri::command]
pub async fn tasks_reset(app: AppHandle, state: State<'_, AppState>, character_id: i64, include_shared: bool) -> AppResult<usize> {
    let s = state.settings();
    let n = logged(&state, "tasks_reset", tasks::reset_current(&state.db.conn(), character_id, include_shared, Utc::now(), &s.reset))?;
    changed(&app, &["taskProgress"]);
    Ok(n)
}

#[tauri::command]
pub async fn tasks_overview(state: State<'_, AppState>) -> AppResult<Vec<CharacterProgress>> {
    let s = state.settings();
    logged(&state, "tasks_overview", tasks::overview(&state.db.conn(), Utc::now(), &s.reset))
}

#[tauri::command]
pub async fn tasks_history(state: State<'_, AppState>, days: i64) -> AppResult<Vec<TaskHistoryRow>> {
    logged(&state, "tasks_history", tasks::history(&state.db.conn(), days, Utc::now()))
}
