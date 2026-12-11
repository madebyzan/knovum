use serde::Deserialize;
use serde_json::{json, Map, Value};
use tauri::AppHandle;

use crate::spaces::actions::{self, discovery, SpaceActionDefinition, SpaceActionImpact};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ListSpaceActionsInput {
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
struct QuerySpaceActionInput {
    action_id: String,
    #[serde(default)]
    parameters: Map<String, Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct InvokeSpaceActionInput {
    action_id: String,
    parameters: Map<String, Value>,
    #[serde(default)]
    input_node_ids: Option<Vec<String>>,
    #[serde(default)]
    model_target: Option<Value>,
}

/// Progressive read-only discovery for the built-in Agent, filtering out
/// canvas text-inference Actions and any unconfigured cloud media modality.
pub(super) fn list_space_actions(app: &AppHandle, arguments: Value) -> Result<Value, String> {
    let input: ListSpaceActionsInput = serde_json::from_value(arguments)
        .map_err(|error| format!("list_space_actions arguments are invalid: {error}"))?;
    let media = discovery::ConfiguredMedia::from_app(app);

    if let Some(action_id) = input
        .action_id
        .as_deref()
        .map(str::trim)
        .filter(|id| !id.is_empty())
    {
        let definition = discovery::require_on_demand_action(
            action_id,
            discovery::AgentSurface::Builtin,
            media,
        )?;
        return Ok(discovery::action_specification(definition, true));
    }

    if let Some(action_ids) = input.action_ids.filter(|ids| !ids.is_empty()) {
        let mut details = Vec::with_capacity(action_ids.len());
        for raw_id in action_ids {
            let definition = discovery::require_on_demand_action(
                raw_id.trim(),
                discovery::AgentSurface::Builtin,
                media,
            )?;
            details.push(discovery::action_specification(definition, true));
        }
        return Ok(json!({ "actions": details }));
    }

    let category_filter = input
        .category
        .as_deref()
        .map(discovery::SpaceActionCategory::parse)
        .transpose()?;
    let format = if input.include_schemas && category_filter.is_some() {
        discovery::CatalogEntryFormat::Specification {
            include_agent_envelope: true,
        }
    } else {
        discovery::CatalogEntryFormat::Compact
    };
    let actions = discovery::catalog_entries(
        actions::definitions().iter().filter(|definition| {
            discovery::is_on_demand(definition, discovery::AgentSurface::Builtin, media)
        }),
        category_filter,
        format,
    );
    Ok(json!({ "actions": actions }))
}

/// Resolves a read-only `query_space_action` call (CQRS read side).
pub(super) fn resolve_query(
    app: &AppHandle,
    arguments: Value,
) -> Result<(&'static SpaceActionDefinition, Value), String> {
    let input: QuerySpaceActionInput = serde_json::from_value(arguments)
        .map_err(|error| format!("query_space_action arguments are invalid: {error}"))?;
    let media = discovery::ConfiguredMedia::from_app(app);
    let definition = discovery::require_on_demand_action(
        input.action_id.trim(),
        discovery::AgentSurface::Builtin,
        media,
    )?;
    if definition.impact != SpaceActionImpact::ReadOnly {
        return Err(format!(
            "query-space-action-not-read-only: {} modifies state; call invoke_space_action instead",
            definition.id
        ));
    }
    Ok((definition, Value::Object(input.parameters)))
}

/// Resolves a mutating/generative `invoke_space_action` call (CQRS command side).
pub(super) fn resolve_invocation(
    app: &AppHandle,
    arguments: Value,
) -> Result<(&'static SpaceActionDefinition, Value), String> {
    let input: InvokeSpaceActionInput = serde_json::from_value(arguments)
        .map_err(|error| format!("invoke_space_action arguments are invalid: {error}"))?;
    let media = discovery::ConfiguredMedia::from_app(app);
    let definition = discovery::require_on_demand_action(
        input.action_id.trim(),
        discovery::AgentSurface::Builtin,
        media,
    )?;
    if definition.impact == SpaceActionImpact::ReadOnly {
        return Err(format!(
            "invoke-space-action-read-only: {} is read-only; call query_space_action instead",
            definition.id
        ));
    }
    let mut normalized = input.parameters;
    if let Some(input_node_ids) = input.input_node_ids {
        normalized.insert("inputNodeIds".into(), Value::from(input_node_ids));
    }
    if let Some(model_target) = input.model_target {
        if !model_target.is_null() {
            normalized.insert("modelTarget".into(), model_target);
        }
    }
    Ok((definition, Value::Object(normalized)))
}
