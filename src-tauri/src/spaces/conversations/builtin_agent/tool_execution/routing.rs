use serde::Deserialize;
use serde_json::Value;

use crate::ai::tasks::TaskTargetSelection;
use crate::spaces::{
    actions::SpaceActionDefinition, conversations::execution::gateway::Gateway, db,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct RequestedModelTarget {
    connection_id: String,
    model_id: String,
}

pub(super) fn parse_requested_target(
    arguments: &Value,
) -> Result<Option<RequestedModelTarget>, String> {
    let Some(value) = arguments.get("modelTarget") else {
        return Ok(None);
    };
    if value.is_null() {
        return Ok(None);
    }
    serde_json::from_value::<RequestedModelTarget>(value.clone())
        .map(Some)
        .map_err(|error| format!("modelTarget is invalid: {error}"))
}

pub(super) async fn selection(
    host: &Gateway,
    action: &SpaceActionDefinition,
    invocation_id: &str,
    requested: Option<RequestedModelTarget>,
) -> Result<Option<Value>, String> {
    let Some(purpose) = action.routing_purpose else {
        return Ok(None);
    };
    let previous: Option<String> = sqlx::query_scalar(
        "SELECT target_selection FROM spaces_conversation_tool_operations WHERE invocation_id=$1",
    )
    .bind(invocation_id)
    .fetch_optional(&host.pool)
    .await
    .map_err(db::sql_error)?
    .flatten();
    if let Some(value) = previous {
        return serde_json::from_str(&value)
            .map(Some)
            .map_err(db::json_error);
    }
    let target = match requested {
        Some(target) => TaskTargetSelection::Model {
            connection_id: target.connection_id,
            model_id: target.model_id,
            temperature: 0.2,
        },
        None => crate::ai::settings::default_selection(&host.app, purpose)
            .map_err(|error| error.to_string())?,
    };
    crate::ai::settings::resolve_task(&host.app, target.clone(), purpose.execution_capability())
        .map_err(|error| error.to_string())?;
    serde_json::to_value(target)
        .map(Some)
        .map_err(db::json_error)
}
