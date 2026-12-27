pub(crate) mod canvas;
mod canvas_inputs;
pub(crate) mod invocation;
pub(crate) mod knowledge_commit;
pub(crate) mod node_actions;
mod read;
pub(crate) mod structure_actions;
mod write;

pub(crate) use invocation::{
    invoke_in_transaction, ActionInvocationOutcome, ActionInvocationRequest,
};

pub(crate) async fn invoke_with_app(
    app: &AppHandle,
    mut request: ActionInvocationRequest,
) -> Result<ActionInvocationOutcome, AppError> {
    let pool = crate::spaces::db::pool(app).await?;
    resolve_target(app, pool, &mut request).await?;
    invocation::invoke_with_app(app, pool, request).await
}

async fn resolve_target(
    app: &AppHandle,
    pool: &sqlx::SqlitePool,
    request: &mut ActionInvocationRequest,
) -> Result<(), AppError> {
    let definition = crate::spaces::actions::require(&request.action_id)?;
    if let Some(purpose) = definition.routing_purpose {
        let inputs = request
            .input_snapshot
            .as_object_mut()
            .ok_or_else(|| AppError::action_input_invalid("inputSnapshot must be an object"))?;
        let targets = inputs
            .entry("targets")
            .or_insert_with(|| serde_json::json!({}))
            .as_object_mut()
            .ok_or_else(|| AppError::action_input_invalid("targets must be an object"))?;
        let target = match targets.get(definition.id) {
            Some(value) => {
                serde_json::from_value(value.clone()).map_err(crate::spaces::db::json_error)?
            }
            None => knovum_ai::settings::default_selection(&crate::ai::runtime(app), purpose)?,
        };
        crate::spaces::ai_policy::resolve_task(
            app,
            pool,
            &request.space_id,
            target.clone(),
            definition
                .execution_capability
                .ok_or("action-target-invalid: execution capability missing")?,
        )
        .await?;
        targets.insert(
            definition.id.into(),
            serde_json::to_value(target).map_err(crate::spaces::db::json_error)?,
        );
    }
    Ok(())
}

use serde_json::Value;
use sqlx::{Sqlite, Transaction};
use tauri::AppHandle;

use crate::foundation::app_error::AppError;
use crate::spaces::{
    authorization::Principal, ingestion::contracts::PreparedCapture, queries::knowledge_projection,
};

#[derive(Default)]
pub(crate) struct PreTransactionResources {
    pub(crate) prepared_capture: Option<PreparedCapture>,
    pub(crate) search_vector: Option<Vec<f32>>,
}

impl PreTransactionResources {
    pub(crate) fn empty() -> Self {
        Self {
            prepared_capture: None,
            search_vector: None,
        }
    }

    pub(crate) fn created_asset_path(&self) -> Option<String> {
        self.prepared_capture
            .as_ref()
            .and_then(|capture| capture.created_asset_path.clone())
    }
}

pub(crate) struct ImmediateActionRequest<'a> {
    pub(crate) app: Option<&'a AppHandle>,
    pub(crate) principal: &'a Principal,
    pub(crate) run_id: Option<&'a str>,
    pub(crate) invocation_id: &'a str,
    pub(crate) space_id: &'a str,
    pub(crate) action_id: &'a str,
    pub(crate) parameters: &'a Value,
    pub(crate) pre_tx: PreTransactionResources,
    pub(crate) now: i64,
}

/// Authoritative check used by architecture/contract tests to guarantee every immediate Action
/// registered in `ACTIONS` is wired to a canonical executor.
#[cfg(test)]
pub(crate) fn has_immediate_handler(action_id: &str) -> bool {
    write::handles(action_id) || read::handles(action_id)
}

/// Prepares network/disk/embedding resources before opening a SQLite write transaction so
/// SQLite's write lock is never held during slow I/O or model inference.
pub(crate) async fn prepare_pre_transaction(
    app: &AppHandle,
    space_id: &str,
    action_id: &str,
    parameters: &Value,
) -> Result<PreTransactionResources, AppError> {
    match action_id {
        "create-node" => {
            let prepared_capture =
                crate::spaces::action_execution::node_actions::create::prepare_external_asset(
                    app, parameters,
                )
                .await?;
            Ok(PreTransactionResources {
                prepared_capture,
                search_vector: None,
            })
        }
        "import-resource" => {
            let prepared_capture =
                crate::spaces::action_execution::node_actions::import_resource::prepare_asset(
                    app, parameters,
                )
                .await?;
            Ok(PreTransactionResources {
                prepared_capture: Some(prepared_capture),
                search_vector: None,
            })
        }
        "search-nodes" => {
            let vector = match parameters
                .get("query")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|q| !q.is_empty())
            {
                Some(query) => {
                    knowledge_projection::embed_search_query(app, query, &[space_id]).await
                }
                None => None,
            };
            Ok(PreTransactionResources {
                prepared_capture: None,
                search_vector: vector,
            })
        }
        _ => Ok(PreTransactionResources::empty()),
    }
}

pub(crate) async fn execute_immediate(
    tx: &mut Transaction<'_, Sqlite>,
    request: ImmediateActionRequest<'_>,
) -> Result<Value, AppError> {
    if write::handles(request.action_id) {
        return write::execute(tx, request).await;
    }
    if read::handles(request.action_id) {
        return read::execute(tx, request).await;
    }
    Err("action-executor-unavailable: immediate Action has no registered handler".into())
}

pub(crate) async fn execute_durable(
    app: &AppHandle,
    action_id: &str,
    claim: &crate::spaces::runs::AttemptClaim,
    parameters: &Value,
    inputs: &Value,
) -> Result<Value, AppError> {
    let space_id = claim.scope.require_space_id()?;
    crate::spaces::derivation::execute_action(
        app,
        action_id,
        space_id,
        parameters,
        inputs,
        crate::spaces::derivation::ExecutionAuthority {
            run_id: claim.run_id.clone(),
            execution_epoch: claim.execution_epoch,
        },
        &claim.cancellation,
    )
    .await
}
