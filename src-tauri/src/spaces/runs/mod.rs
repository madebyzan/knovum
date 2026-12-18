use crate::foundation::app_error::AppError;
mod active_attempts;
mod attempt;
mod budget;
mod children;
mod contracts;
mod desktop_tasks;
pub(crate) use desktop_tasks::snapshot as desktop_tasks;
mod events;
mod intervention;
pub(crate) mod live_activity;
pub(crate) mod observation;
mod repository;
mod retry;
mod run_rows;
mod runtime;
mod scheduler;
mod signals;
pub(crate) mod stream;

pub(crate) use attempt::{AttemptClaim, StepOutcome};
pub(crate) use budget::{record_tokens_in_transaction, record_usage};
pub(crate) use children::{child_settlement, drain_children, wait_for_children};
pub(crate) use contracts::{RunKind, RunObservation, RunState, StepState, WaitReason};
pub(crate) use events::append_event;
pub use events::RunEventKind;
#[cfg(any(test, feature = "contract-codegen"))]
pub use live_activity::RunActivity;
#[cfg(any(test, feature = "contract-codegen"))]
pub(crate) use observation::{RunEvent, StepObservation};
pub(crate) use repository::{
    create_run_in_transaction, load_run, request_cancellation_in_transaction, transition_run,
    NewRun,
};
pub(crate) use runtime::{start as start_scheduler, SchedulerHooks};
pub(crate) use signals::{announce as announce_change, subscribe as subscribe_to_changes};

pub(crate) async fn request_cancellation(
    pool: &sqlx::SqlitePool,
    run_id: &str,
) -> Result<(), String> {
    repository::request_control(pool, run_id, "cancel").await
}

pub(crate) async fn stop_runs_owing(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    node_ids: &[String],
    now: i64,
) -> Result<(), String> {
    let run_ids: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT run_id FROM spaces_reserved_outputs \
         WHERE space_id=$1 AND node_id IN (SELECT value FROM json_each($2)) ORDER BY run_id",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(node_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(crate::spaces::db::sql_error)?;
    for run_id in run_ids {
        request_cancellation_in_transaction(tx, &run_id, now).await?;
    }
    Ok(())
}

pub(crate) async fn cancel_active_attempts(
    pool: &sqlx::SqlitePool,
    run_id: &str,
) -> Result<(), String> {
    active_attempts::cancel_tree(pool, run_id).await
}

pub(crate) async fn request_pause(pool: &sqlx::SqlitePool, run_id: &str) -> Result<(), String> {
    repository::request_control(pool, run_id, "pause").await
}

pub(crate) async fn request_resume(pool: &sqlx::SqlitePool, run_id: &str) -> Result<(), String> {
    repository::request_control(pool, run_id, "resume").await
}

pub(crate) async fn enter_intervention_wait(
    pool: &sqlx::SqlitePool,
    run_id: &str,
    reason: &str,
) -> Result<(), String> {
    let waiting = sqlx::query(
        "UPDATE spaces_runs SET state='waiting',wait_reason=$1,state_version=state_version+1 \
         WHERE id=$2 AND completed_at IS NULL AND cancel_requested_at IS NULL \
         AND pause_requested_at IS NULL",
    )
    .bind(reason)
    .bind(run_id)
    .execute(pool)
    .await
    .map_err(crate::spaces::db::sql_error)?;
    crate::spaces::db::require_one(waiting, "conversation-tool-run-inactive")?;
    announce_change();
    Ok(())
}

pub(crate) async fn resume_from_intervention_wait(
    pool: &sqlx::SqlitePool,
    run_id: &str,
) -> Result<(), String> {
    let resumed = sqlx::query(
        "UPDATE spaces_runs SET state='running',wait_reason=NULL,state_version=state_version+1 \
         WHERE id=$1 AND state IN ('waiting','running') AND completed_at IS NULL \
         AND cancel_requested_at IS NULL AND pause_requested_at IS NULL",
    )
    .bind(run_id)
    .execute(pool)
    .await
    .map_err(crate::spaces::db::sql_error)?;
    crate::spaces::db::require_one(resumed, "conversation-tool-run-inactive")
}

pub(crate) async fn get_run(
    app: tauri::AppHandle,
    run_id: String,
) -> Result<RunObservation, AppError> {
    Ok((load_run(crate::spaces::db::pool(&app).await?, &run_id).await)?)
}

pub(crate) async fn retry_run(
    app: tauri::AppHandle,
    run_id: String,
    step_ids: Vec<String>,
) -> Result<RunObservation, AppError> {
    Ok((retry::create_retry(crate::spaces::db::pool(&app).await?, &run_id, &step_ids).await)?)
}

#[tauri::command]
pub async fn list_run_steps(
    app: tauri::AppHandle,
    run_id: String,
) -> Result<Vec<observation::StepObservation>, AppError> {
    Ok((observation::list_steps(crate::spaces::db::pool(&app).await?, &run_id).await)?)
}

#[tauri::command]
pub async fn list_run_events(
    app: tauri::AppHandle,
    run_id: String,
    after_sequence: i64,
) -> Result<Vec<observation::RunEvent>, AppError> {
    Ok((observation::list_events(
        crate::spaces::db::pool(&app).await?,
        &run_id,
        after_sequence,
    )
    .await)?)
}

#[tauri::command]
pub async fn reconcile_run_step(
    app: tauri::AppHandle,
    step_id: String,
    expected_version: i64,
    decision: intervention::ReconciliationDecision,
) -> Result<(), AppError> {
    Ok((intervention::reconcile(
        crate::spaces::db::pool(&app).await?,
        &step_id,
        expected_version,
        decision,
    )
    .await)?)
}
#[cfg(test)]
mod tests;
