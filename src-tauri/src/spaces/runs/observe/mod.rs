use crate::foundation::app_error::AppError;
use sqlx::SqlitePool;
use tauri::ipc::Channel;

use super::{load_run, run_rows, subscribe_to_changes, RunObservation};
use crate::spaces::db;

#[tauri::command]
pub async fn list_active_resource_runs(
    app: tauri::AppHandle,
) -> Result<Vec<RunObservation>, AppError> {
    let pool: &SqlitePool = db::pool(&app).await?;
    Ok(active_resource_runs(pool).await?)
}

async fn active_resource_runs(pool: &SqlitePool) -> Result<Vec<RunObservation>, String> {
    let rows = sqlx::query(
        "SELECT * FROM spaces_runs WHERE kind IN ('workflow','action')
         AND parent_run_id IS NULL AND completed_at IS NULL ORDER BY created_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    rows.iter()
        .map(run_rows::parse_observation)
        .collect::<Result<_, _>>()
}

#[cfg(test)]
mod tests;

async fn latest_event_sequence(pool: &SqlitePool, run_id: &str) -> Result<i64, String> {
    sqlx::query_scalar("SELECT COALESCE(MAX(sequence), 0) FROM spaces_run_events WHERE run_id = $1")
        .bind(run_id)
        .fetch_one(pool)
        .await
        .map_err(db::sql_error)
}

#[tauri::command]
pub async fn observe_run(
    app: tauri::AppHandle,
    run_id: String,
    updates: Channel<RunObservation>,
) -> Result<(), AppError> {
    let pool = crate::spaces::db::pool(&app).await?;
    let mut changes = subscribe_to_changes();
    let mut last_sent = None;
    loop {
        let run = load_run(pool, &run_id).await?;
        let event_seq = latest_event_sequence(pool, &run_id).await?;
        let signature = (run.state_version, run.activity.clone(), event_seq);
        if last_sent.as_ref() != Some(&signature) || run.state.is_terminal() {
            updates
                .send(run.clone())
                .map_err(|error| error.to_string())?;
            last_sent = Some(signature);
        }
        if run.state.is_terminal() {
            return Ok(());
        }
        changes.changed().await.map_err(|error| error.to_string())?;
    }
}
