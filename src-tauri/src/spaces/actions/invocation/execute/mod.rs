use sqlx::{Sqlite, SqlitePool, Transaction};

mod authorization;
mod durable;

use super::{digest::request_digest, store, ActionInvocationOutcome, ActionInvocationRequest};
use crate::foundation::app_error::AppError;
use crate::spaces::{
    actions::{SpaceActionExecutionMode, SpaceActionImpact},
    authorization::load_grant,
    db,
};

#[cfg(test)]
pub(super) async fn invoke(
    pool: &SqlitePool,
    request: ActionInvocationRequest,
) -> Result<ActionInvocationOutcome, AppError> {
    let mut tx = db::begin_write(pool).await?;
    let outcome = invoke_in_transaction_with_app(&mut tx, None, &request).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(outcome)
}

pub(crate) async fn invoke_with_app(
    app: &tauri::AppHandle,
    pool: &SqlitePool,
    request: ActionInvocationRequest,
) -> Result<ActionInvocationOutcome, AppError> {
    let mut tx = db::begin_write(pool).await?;
    let outcome = invoke_in_transaction_with_app(&mut tx, Some(app), &request).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(outcome)
}

pub(crate) async fn invoke_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    request: &ActionInvocationRequest,
) -> Result<ActionInvocationOutcome, AppError> {
    invoke_in_transaction_with_app(tx, None, request).await
}

async fn invoke_in_transaction_with_app(
    tx: &mut Transaction<'_, Sqlite>,
    app: Option<&tauri::AppHandle>,
    request: &ActionInvocationRequest,
) -> Result<ActionInvocationOutcome, AppError> {
    request.validate_identity()?;
    let definition = crate::spaces::actions::require(&request.action_id)?;
    validate_definition(definition, request)?;
    let digest = request_digest(request)?;
    let now = crate::foundation::clock::unix_time_millis()?;
    let authorization = load_grant(tx, &request.grant_id).await?;
    authorization::authorize(&authorization, definition, request, now)?;
    authorization::require_active_parent(tx, request.parent_run_id.as_deref()).await?;
    if let Some(outcome) = store::load_existing(tx, request, &digest).await? {
        return Ok(outcome);
    }
    let outcome = execute(
        tx,
        app,
        request,
        &authorization,
        definition.execution_mode,
        definition.impact,
        now,
    )
    .await?;
    store::save_outcome(tx, request, &authorization, &digest, &outcome, now).await?;
    Ok(outcome)
}

fn validate_definition(
    definition: &crate::spaces::actions::SpaceActionDefinition,
    request: &ActionInvocationRequest,
) -> Result<(), AppError> {
    if definition.version != request.action_version {
        return Err("action-version-unavailable: SpaceAction version is unavailable".into());
    }
    Ok(crate::spaces::actions::validate_parameters(
        definition,
        &request.parameters,
    )?)
}

async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    app: Option<&tauri::AppHandle>,
    request: &ActionInvocationRequest,
    authorization: &crate::spaces::authorization::AuthorizationContext,
    mode: SpaceActionExecutionMode,
    impact: SpaceActionImpact,
    now: i64,
) -> Result<ActionInvocationOutcome, AppError> {
    match mode {
        SpaceActionExecutionMode::Immediate => {
            let mut action_output = crate::spaces::action_execution::execute_immediate(
                tx,
                crate::spaces::action_execution::ImmediateActionRequest {
                    app,
                    principal: &authorization.principal,
                    run_id: request.parent_run_id.as_deref(),
                    invocation_id: &request.invocation_id,
                    space_id: &request.space_id,
                    action_id: &request.action_id,
                    parameters: &request.parameters,
                    now,
                },
            )
            .await?;
            let is_node_survey = request.action_id == "search-knowledge"
                && request
                    .parameters
                    .get("mode")
                    .and_then(serde_json::Value::as_str)
                    == Some("nodes");
            let reading = (!is_node_survey)
                .then(|| {
                    crate::spaces::knowledge::grounding::Reading::of_action(&request.action_id)
                })
                .flatten();
            if let (Some(run_id), Some(reading)) = (request.parent_run_id.as_deref(), reading) {
                crate::spaces::knowledge::grounding::number_passages(
                    tx,
                    run_id,
                    reading,
                    &mut action_output,
                )
                .await?;
            }
            Ok(if impact == SpaceActionImpact::ReadOnly {
                ActionInvocationOutcome::Projection {
                    projection: action_output,
                }
            } else {
                ActionInvocationOutcome::CommittedReceipt {
                    receipt: action_output,
                }
            })
        }
        SpaceActionExecutionMode::Durable => {
            Ok(durable::create(tx, request, authorization, now).await?)
        }
    }
}
