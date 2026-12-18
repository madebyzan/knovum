use tauri::AppHandle;

use crate::foundation::app_error::AppResult;
use crate::spaces::{
    conversations::{
        builtin_agent,
        tool_operations::{decisions, intervention::ToolOperationDecision},
    },
    db, run_control, runs,
};

#[tauri::command]
pub async fn decide_conversation_tool_operation(
    app: AppHandle,
    operation_id: String,
    decision: ToolOperationDecision,
) -> AppResult<()> {
    let pool = db::pool(&app).await?;
    let run_id = decisions::apply(pool, &operation_id, decision).await?;
    runs::announce_change();
    if matches!(decision, ToolOperationDecision::Stop) {
        let receipt = run_control::cancel_run(app, run_id)
            .await
            .map_err(|error| error.to_string())?;
        for error in receipt.interruption_errors {
            log::warn!("Stopped conversation tool Run with pending interruption: {error}");
        }
        return Ok(());
    }
    let run = runs::load_run(pool, &run_id).await?;
    let (pending, pause_clear): (i64, bool) = sqlx::query_as("SELECT (SELECT count(*) FROM spaces_conversation_tool_operations WHERE run_id=r.id AND ((state='prepared' AND approval IS NULL) OR (state='outcome_unknown' AND resolution IS NULL))), pause_requested_at IS NULL FROM spaces_runs r WHERE id=$1")
        .bind(&run_id).fetch_one(pool).await.map_err(db::sql_error)?;
    if pending == 0
        && pause_clear
        && run.kind == runs::RunKind::BuiltinAgent
        && run.state == runs::RunState::Waiting
    {
        builtin_agent::resume(app, &run_id).await?;
    }
    Ok(())
}
