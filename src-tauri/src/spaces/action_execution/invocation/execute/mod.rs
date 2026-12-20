use sqlx::{Sqlite, SqlitePool, Transaction};

mod authorization;
mod durable;

use super::{digest::request_digest, store, ActionInvocationOutcome, ActionInvocationRequest};
use crate::foundation::app_error::AppError;
use crate::spaces::{
    action_execution::PreTransactionResources,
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
    let outcome =
        invoke_in_transaction_with_app(&mut tx, None, &request, PreTransactionResources::empty())
            .await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(outcome)
}

pub(crate) async fn invoke_with_app(
    app: &tauri::AppHandle,
    pool: &SqlitePool,
    request: ActionInvocationRequest,
) -> Result<ActionInvocationOutcome, AppError> {
    request.validate_identity()?;
    let definition = crate::spaces::actions::require(&request.action_id)?;
    validate_definition(definition, &request)?;
    let digest = request_digest(&request)?;

    // Authorize and check idempotency before running any network/disk/embedding pre-tx side effects.
    if let Some(existing) = preflight_invocation(pool, definition, &request, &digest).await? {
        return Ok(existing);
    }

    let pre_tx = if definition.execution_mode == SpaceActionExecutionMode::Immediate {
        crate::spaces::action_execution::prepare_pre_transaction(
            app,
            &request.space_id,
            &request.action_id,
            &request.parameters,
        )
        .await?
    } else {
        PreTransactionResources::empty()
    };
    let created_asset = pre_tx.created_asset_path();
    let settles_retrieval = matches!(
        request.action_id.as_str(),
        "move-nodes-to-space" | "delete-nodes"
    );

    let tx_result = async {
        let mut tx = db::begin_write(pool).await?;
        let (outcome, replayed) = invoke_validated_in_transaction(
            &mut tx,
            Some(app),
            definition,
            &request,
            &digest,
            pre_tx,
        )
        .await?;
        tx.commit().await.map_err(db::sql_error)?;
        Ok::<_, AppError>((outcome, replayed))
    }
    .await;

    match tx_result {
        Ok((outcome, replayed)) => {
            if replayed {
                crate::spaces::ingestion::capture::cleanup_asset(created_asset).await;
            } else {
                if matches!(outcome, ActionInvocationOutcome::AcceptedRun { .. }) {
                    crate::spaces::runs::announce_change();
                }
                if settles_retrieval {
                    crate::spaces::knowledge::retrieval::invalidation_outbox::settle(
                        &crate::spaces::knowledge::runtime(app),
                        pool,
                    )
                    .await;
                }
            }
            Ok(outcome)
        }
        Err(error) => {
            crate::spaces::ingestion::capture::cleanup_asset(created_asset).await;
            Err(error)
        }
    }
}

async fn preflight_invocation(
    pool: &SqlitePool,
    definition: &crate::spaces::actions::SpaceActionDefinition,
    request: &ActionInvocationRequest,
    digest: &str,
) -> Result<Option<ActionInvocationOutcome>, AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let mut tx = pool.begin().await.map_err(db::sql_error)?;
    let authorization = load_grant(&mut tx, &request.grant_id).await?;
    authorization::authorize(&authorization, definition, request, now)?;
    authorization::require_active_parent(&mut tx, request.parent_run_id.as_deref()).await?;
    let existing = store::load_existing(&mut tx, request, digest).await?;
    Ok(existing)
}

pub(crate) async fn invoke_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    request: &ActionInvocationRequest,
) -> Result<ActionInvocationOutcome, AppError> {
    invoke_in_transaction_with_app(tx, None, request, PreTransactionResources::empty()).await
}

async fn invoke_in_transaction_with_app(
    tx: &mut Transaction<'_, Sqlite>,
    app: Option<&tauri::AppHandle>,
    request: &ActionInvocationRequest,
    pre_tx: PreTransactionResources,
) -> Result<ActionInvocationOutcome, AppError> {
    request.validate_identity()?;
    let definition = crate::spaces::actions::require(&request.action_id)?;
    validate_definition(definition, request)?;
    let digest = request_digest(request)?;
    let (outcome, _) =
        invoke_validated_in_transaction(tx, app, definition, request, &digest, pre_tx).await?;
    Ok(outcome)
}

async fn invoke_validated_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    app: Option<&tauri::AppHandle>,
    definition: &crate::spaces::actions::SpaceActionDefinition,
    request: &ActionInvocationRequest,
    digest: &str,
    pre_tx: PreTransactionResources,
) -> Result<(ActionInvocationOutcome, bool), AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let authorization = load_grant(tx, &request.grant_id).await?;
    authorization::authorize(&authorization, definition, request, now)?;
    authorization::require_active_parent(tx, request.parent_run_id.as_deref()).await?;
    if let Some(outcome) = store::load_existing(tx, request, digest).await? {
        return Ok((outcome, true));
    }
    let outcome = execute(
        tx,
        app,
        request,
        &authorization,
        definition.execution_mode,
        definition.impact,
        pre_tx,
        now,
    )
    .await?;
    store::save_outcome(tx, request, &authorization, digest, &outcome, now).await?;
    Ok((outcome, false))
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

#[allow(clippy::too_many_arguments)]
async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    app: Option<&tauri::AppHandle>,
    request: &ActionInvocationRequest,
    authorization: &crate::spaces::authorization::AuthorizationContext,
    mode: SpaceActionExecutionMode,
    impact: SpaceActionImpact,
    pre_tx: PreTransactionResources,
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
                    pre_tx,
                    now,
                },
            )
            .await?;
            let is_node_survey = request.action_id == "search-nodes"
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
