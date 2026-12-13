use serde::Deserialize;
use serde_json::{Map, Value};
use tauri::AppHandle;

use crate::spaces::actions::{
    discovery::{self, AgentSurface, ListActionsQuery},
    RequestedModelTarget, SpaceActionDefinition,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ListActionsInput {
    #[serde(default)]
    category: Option<String>,
    #[serde(default)]
    include_schemas: bool,
    #[serde(default)]
    action_id: Option<String>,
    #[serde(default)]
    action_ids: Option<Vec<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct QueryActionInput {
    action_id: String,
    #[serde(default)]
    parameters: Map<String, Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RunActionInput {
    action_id: String,
    parameters: Map<String, Value>,
    #[serde(default)]
    input_node_ids: Option<Vec<String>>,
    #[serde(default)]
    model_target: Option<RequestedModelTarget>,
}

pub(super) struct ResolvedRunAction {
    pub(super) definition: &'static SpaceActionDefinition,
    pub(super) parameters: Value,
    pub(super) input_node_ids: Option<Vec<String>>,
    pub(super) model_target: Option<RequestedModelTarget>,
}

/// Progressive read-only discovery for the built-in Agent, delegating to the unified discovery engine.
pub(super) fn list_actions(app: &AppHandle, arguments: Value) -> Result<Value, String> {
    let input: ListActionsInput = serde_json::from_value(arguments)
        .map_err(|error| format!("list_actions arguments are invalid: {error}"))?;
    let media = discovery::ConfiguredMedia::from_app(app);
    discovery::list_on_demand_actions(
        ListActionsQuery {
            category: input.category.as_deref(),
            include_schemas: input.include_schemas,
            action_id: input.action_id.as_deref(),
            action_ids: input.action_ids.as_deref(),
        },
        AgentSurface::Builtin,
        media,
    )
}

/// Resolves a read-only `query_action` call (CQRS read side).
pub(super) fn resolve_query(
    app: &AppHandle,
    arguments: Value,
) -> Result<(&'static SpaceActionDefinition, Value), String> {
    let input: QueryActionInput = serde_json::from_value(arguments)
        .map_err(|error| format!("query_action arguments are invalid: {error}"))?;
    let media = discovery::ConfiguredMedia::from_app(app);
    let definition =
        discovery::require_query_action(&input.action_id, AgentSurface::Builtin, media)?;
    Ok((definition, Value::Object(input.parameters)))
}

/// Resolves a mutating/generative `run_action` call (CQRS command side).
pub(super) fn resolve_invocation(
    app: &AppHandle,
    arguments: Value,
) -> Result<ResolvedRunAction, String> {
    let input: RunActionInput = serde_json::from_value(arguments)
        .map_err(|error| format!("run_action arguments are invalid: {error}"))?;
    let media = discovery::ConfiguredMedia::from_app(app);
    let definition = discovery::require_run_action(&input.action_id, AgentSurface::Builtin, media)?;
    Ok(ResolvedRunAction {
        definition,
        parameters: Value::Object(input.parameters),
        input_node_ids: input.input_node_ids,
        model_target: input.model_target,
    })
}
