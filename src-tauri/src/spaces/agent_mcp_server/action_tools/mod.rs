use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, ErrorData as McpError};
use serde_json::{Map, Value};
use tauri::AppHandle;

use super::{
    arguments::{ListActionsArgs, QueryActionArgs, RunActionArgs},
    json_text, mcp_error,
    session_mode::ExternalMcpPolicy,
    SpaceMcpServer,
};
use crate::spaces::{
    actions::{
        self,
        discovery::{self, AgentSurface, ListActionsQuery},
        RequestedModelTarget, SpaceActionDefinition, SpaceActionScope,
    },
    authorization,
};
mod invocation;

#[tool_router(router = action_router, vis = "pub(super)")]
impl SpaceMcpServer {
    #[tool(
        description = "Inspect on-demand Space Actions permitted in this session and load their parameter schemas. Filter by category (content, structure, knowledge, generation) with optional includeSchemas=true, or pass actionId / actionIds to load exact schemas in one call.",
        annotations(read_only_hint = true)
    )]
    async fn list_actions(
        &self,
        Parameters(args): Parameters<ListActionsArgs>,
    ) -> Result<String, McpError> {
        self.require_space(&args.space_id)?;
        self.authorize_read(&args.space_id).await?;
        let surface = self.surface();
        let media = discovery::ConfiguredMedia::from_app(&self.app);
        let payload = discovery::list_on_demand_actions(
            ListActionsQuery {
                category: args.category.as_deref(),
                include_schemas: args.include_schemas,
                action_id: args.action_id.as_deref(),
                action_ids: args.action_ids.as_deref(),
            },
            surface,
            media,
        )
        .map_err(mcp_error)?;
        json_text(payload)
    }

    #[tool(
        description = "Execute an on-demand read-only Space Action (such as list-object-types, list-relations, list-provenance, list-node-annotations, list-knowledge-events, find-relation-path, list-knowledge-health, or list-ai-models).",
        annotations(read_only_hint = true)
    )]
    async fn query_action(
        &self,
        Parameters(args): Parameters<QueryActionArgs>,
    ) -> Result<String, McpError> {
        self.require_space(&args.space_id)?;
        let surface = self.surface();
        let media = discovery::ConfiguredMedia::from_app(&self.app);
        let definition =
            discovery::require_query_action(&args.action_id, surface, media).map_err(mcp_error)?;
        if let Some(policy) = self.mode.external_policy() {
            self.authorize_read(&args.space_id).await?;
            let outcome = invoke_for_external_client(
                &self.app,
                policy,
                args.space_id,
                None,
                definition,
                Value::Object(args.parameters),
                Value::Object(Default::default()),
                Value::Object(Default::default()),
                None,
            )
            .await?;
            return json_text(outcome);
        }
        let turn = self.mode.require_turn()?;
        let invocation_id = uuid::Uuid::new_v4().to_string();
        let outcome = invocation::invoke(
            self,
            &turn.run_id,
            crate::spaces::action_execution::ActionInvocationRequest {
                invocation_id: invocation_id.clone(),
                idempotency_key: invocation_id,
                grant_id: turn.grant_id.clone(),
                space_id: args.space_id,
                action_id: definition.id.into(),
                action_version: definition.version,
                parameters: Value::Object(args.parameters),
                input_snapshot: Value::Object(Default::default()),
                expected_revisions: Value::Object(Default::default()),
                parent_run_id: Some(turn.run_id.clone()),
            },
            "query_action",
        )
        .await
        .map_err(mcp_error)?;
        render_turn_receipt(outcome)
    }

    #[tool(
        description = "Execute a state-changing or generative Space Action (such as create-node, update-node, delete-nodes, move-nodes-to-space, capture-webpage, import-resource, import-media, create-section, update-section, dissolve-section, move-nodes-to-section, create-group, update-group, dissolve-group, arrange-nodes, review-provenance, commit-knowledge-changes, render-document, generate-image, or generate-video) through authorization and receipts. Inspect its schema with list_actions first."
    )]
    async fn run_action(
        &self,
        Parameters(args): Parameters<RunActionArgs>,
    ) -> Result<String, McpError> {
        self.require_space(&args.space_id)?;
        let surface = self.surface();
        let media = discovery::ConfiguredMedia::from_app(&self.app);
        let definition =
            discovery::require_run_action(&args.action_id, surface, media).map_err(mcp_error)?;
        let cross_space_target = if definition.scope == SpaceActionScope::CrossSpace {
            let target_id = args
                .parameters
                .get("targetSpaceId")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|id| !id.is_empty())
                .ok_or_else(|| {
                    mcp_error("action-input-invalid: cross-Space action requires targetSpaceId")
                })?
                .to_owned();
            self.require_space(&target_id)?;
            self.authorize_write(&target_id).await?;
            Some(target_id)
        } else {
            None
        };

        let input_snapshot = merge_input_snapshot(
            args.input_snapshot,
            args.input_node_ids,
            args.model_target,
            definition.id,
        )
        .map_err(mcp_error)?;

        if let Some(policy) = self.mode.external_policy() {
            self.authorize_write(&args.space_id).await?;
            let source_space = args.space_id.clone();
            let outcome = invoke_for_external_client(
                &self.app,
                policy,
                args.space_id,
                cross_space_target.as_deref(),
                definition,
                Value::Object(args.parameters),
                Value::Object(input_snapshot),
                Value::Object(args.expected_revisions),
                args.idempotency_key,
            )
            .await?;
            let _ = tauri::Emitter::emit(
                &self.app,
                crate::foundation::tauri_events::SPACES_EXTERNAL_CHANGED,
                &source_space,
            );
            if let Some(ref target_space) = cross_space_target {
                let _ = tauri::Emitter::emit(
                    &self.app,
                    crate::foundation::tauri_events::SPACES_EXTERNAL_CHANGED,
                    target_space,
                );
            }
            return json_text(outcome);
        }
        let turn = self.mode.require_turn()?;
        let invocation_id = uuid::Uuid::new_v4().to_string();
        let idempotency_key = args
            .idempotency_key
            .map(|key| key.trim().to_owned())
            .filter(|key| !key.is_empty())
            .unwrap_or_else(|| invocation_id.clone());
        let outcome = invocation::invoke(
            self,
            &turn.run_id,
            crate::spaces::action_execution::ActionInvocationRequest {
                invocation_id,
                idempotency_key,
                grant_id: turn.grant_id.clone(),
                space_id: args.space_id,
                action_id: definition.id.into(),
                action_version: definition.version,
                parameters: Value::Object(args.parameters),
                input_snapshot: Value::Object(input_snapshot),
                expected_revisions: Value::Object(args.expected_revisions),
                parent_run_id: Some(turn.run_id.clone()),
            },
            "run_action",
        )
        .await
        .map_err(mcp_error)?;
        render_turn_receipt(outcome)
    }
}

fn render_turn_receipt(receipt: Value) -> Result<String, McpError> {
    if receipt.get("isError").and_then(Value::as_bool) == Some(true) {
        let message = receipt
            .get("content")
            .and_then(Value::as_array)
            .and_then(|items| items.first())
            .and_then(|item| item.get("text"))
            .and_then(Value::as_str)
            .unwrap_or("Space Action execution failed");
        return Err(mcp_error(message));
    }
    json_text(receipt)
}

fn merge_input_snapshot(
    mut snapshot: Map<String, Value>,
    input_node_ids: Option<Vec<String>>,
    model_target: Option<RequestedModelTarget>,
    action_id: &str,
) -> Result<Map<String, Value>, String> {
    if let Some(ids) = input_node_ids {
        snapshot.insert("inputNodeIds".into(), Value::from(ids));
    }
    if let Some(target) = model_target {
        let selection = serde_json::to_value(target.into_task_selection())
            .map_err(|error| format!("modelTarget serialization failed: {error}"))?;
        let targets = snapshot
            .entry("targets")
            .or_insert_with(|| Value::Object(Map::new()));
        if let Some(map) = targets.as_object_mut() {
            map.insert(action_id.to_owned(), selection);
        }
    }
    Ok(snapshot)
}

#[allow(clippy::too_many_arguments)]
async fn invoke_for_external_client(
    app: &AppHandle,
    policy: &ExternalMcpPolicy,
    space_id: String,
    cross_space_target: Option<&str>,
    definition: &'static SpaceActionDefinition,
    parameters: Value,
    input_snapshot: Value,
    expected_revisions: Value,
    idempotency_key: Option<String>,
) -> Result<crate::spaces::action_execution::ActionInvocationOutcome, McpError> {
    let media = discovery::ConfiguredMedia::from_app(app);
    let surface = AgentSurface::ExternalMcp(policy);
    let allowed_actions: Vec<String> = actions::definitions()
        .iter()
        .filter(|action| discovery::is_surface_visible(action, surface, media))
        .map(|action| action.id.to_owned())
        .collect();
    let grant_id = authorization::ensure_external_agent_grant(
        app,
        &space_id,
        cross_space_target,
        &policy.actor_id(),
        allowed_actions,
    )
    .await
    .map_err(mcp_error)?;
    let invocation_id = uuid::Uuid::new_v4().to_string();
    let scoped_key = match idempotency_key
        .as_deref()
        .map(str::trim)
        .filter(|raw| !raw.is_empty())
    {
        Some(raw) => {
            use sha2::{Digest, Sha256};
            let mut hasher = Sha256::new();
            hasher.update(policy.client_id.as_bytes());
            hasher.update(b":");
            hasher.update(raw.as_bytes());
            let digest = hex::encode(hasher.finalize());
            format!("ext-mcp:{}", &digest[..32])
        }
        None => format!("ext-mcp:{invocation_id}"),
    };
    crate::spaces::action_execution::invoke_with_app(
        app,
        crate::spaces::action_execution::ActionInvocationRequest {
            invocation_id,
            idempotency_key: scoped_key,
            grant_id,
            space_id,
            action_id: definition.id.into(),
            action_version: definition.version,
            parameters,
            input_snapshot,
            expected_revisions,
            parent_run_id: None,
        },
    )
    .await
    .map_err(mcp_error)
}

pub(super) fn desktop_agent_action_ids(app: &AppHandle) -> Vec<String> {
    let media = discovery::ConfiguredMedia::from_app(app);
    let surface = AgentSurface::DesktopMcp { multi_space: false };
    actions::definitions()
        .iter()
        .filter(|action| discovery::is_surface_visible(action, surface, media))
        .map(|action| action.id.to_owned())
        .collect()
}

#[cfg(test)]
mod tests;
