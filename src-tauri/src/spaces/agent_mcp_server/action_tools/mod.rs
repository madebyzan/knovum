use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, ErrorData as McpError};
use serde_json::{json, Value};
use tauri::AppHandle;

use super::{
    arguments::{InvokeActionArgs, ListActionsArgs, QueryActionArgs},
    session_mode::ExternalMcpPolicy,
    support::{json_text, mcp_error},
    SpaceMcpServer,
};
use crate::spaces::{
    actions::{self, discovery, SpaceActionDefinition, SpaceActionImpact},
    authorization,
};
mod invocation;

#[tool_router(router = action_router, vis = "pub(super)")]
impl SpaceMcpServer {
    #[tool(
        description = "Inspect on-demand Space Actions and load their parameter schemas. Filter by category (content, knowledge, structure, generation) with optional include_schemas=true, or pass action_id / action_ids to load exact schemas in one call.",
        annotations(read_only_hint = true)
    )]
    async fn list_space_actions(
        &self,
        Parameters(args): Parameters<ListActionsArgs>,
    ) -> Result<String, McpError> {
        self.require_space(&args.space_id)?;
        self.authorize_read(&args.space_id).await?;
        let external = self.mode.external_policy();
        let media = discovery::ConfiguredMedia::from_app(&self.app);
        if let Some(action_id) = args
            .action_id
            .as_deref()
            .map(str::trim)
            .filter(|id| !id.is_empty())
        {
            let definition = require_visible_action(action_id, external, media)?;
            return json_text(discovery::action_specification(definition, false));
        }
        if let Some(action_ids) = args.action_ids.filter(|ids| !ids.is_empty()) {
            let mut details = Vec::with_capacity(action_ids.len());
            for raw_id in action_ids {
                let definition = require_visible_action(raw_id.trim(), external, media)?;
                details.push(discovery::action_specification(definition, false));
            }
            return json_text(json!({ "actions": details }));
        }
        let category_filter = args
            .category
            .as_deref()
            .map(discovery::SpaceActionCategory::parse)
            .transpose()
            .map_err(mcp_error)?;
        let format = if args.include_schemas && category_filter.is_some() {
            discovery::CatalogEntryFormat::Specification {
                include_agent_envelope: false,
            }
        } else {
            discovery::CatalogEntryFormat::Compact
        };
        let descriptors = discovery::catalog_entries(
            actions::definitions().iter().filter(|action| {
                discovery::is_on_demand(action, discovery::AgentSurface::DesktopMcp, media)
                    && external.is_none_or(|policy| is_external_action_allowed(policy, action))
            }),
            category_filter,
            format,
        );
        json_text(descriptors)
    }

    #[tool(
        description = "Execute an on-demand read-only Space Action (such as list-object-types, list-relations, list-provenance, list-knowledge-events, find-relation-path, or list-ai-models).",
        annotations(read_only_hint = true)
    )]
    async fn query_space_action(
        &self,
        Parameters(args): Parameters<QueryActionArgs>,
    ) -> Result<String, McpError> {
        self.require_space(&args.space_id)?;
        let media = discovery::ConfiguredMedia::from_app(&self.app);
        let definition = discovery::require_on_demand_action(
            args.action_id.trim(),
            discovery::AgentSurface::DesktopMcp,
            media,
        )
        .map_err(mcp_error)?;
        if definition.impact != SpaceActionImpact::ReadOnly {
            return Err(mcp_error(format!(
                "query-space-action-not-read-only: {} modifies state; call invoke_space_action instead",
                definition.id
            )));
        }
        if let Some(policy) = self.mode.external_policy() {
            self.authorize_read(&args.space_id).await?;
            let outcome = invoke_for_external_client(
                &self.app,
                policy,
                args.space_id,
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
            actions::ActionInvocationRequest {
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
            "query_space_action",
        )
        .await
        .map_err(mcp_error)?;
        json_text(outcome)
    }

    #[tool(
        description = "Execute a state-changing or generative Space Action (such as create-node, update-node, delete-nodes, render-document, commit-knowledge-changes, edit-space-structure, generate-image, or generate-video) through authorization and receipts. Inspect its schema with list_space_actions first."
    )]
    async fn invoke_space_action(
        &self,
        Parameters(args): Parameters<InvokeActionArgs>,
    ) -> Result<String, McpError> {
        self.require_space(&args.space_id)?;
        let media = discovery::ConfiguredMedia::from_app(&self.app);
        let definition = discovery::require_on_demand_action(
            args.action_id.trim(),
            discovery::AgentSurface::DesktopMcp,
            media,
        )
        .map_err(mcp_error)?;
        if definition.impact == SpaceActionImpact::ReadOnly {
            return Err(mcp_error(format!(
                "invoke-space-action-read-only: {} is read-only; call query_space_action instead",
                definition.id
            )));
        }
        if let Some(policy) = self.mode.external_policy() {
            self.authorize_read(&args.space_id).await?;
            if !policy.allows_write_action(definition.id) {
                return Err(mcp_error(format!(
                    "permission-denied: external MCP client is not authorized to invoke {}",
                    definition.id
                )));
            }
            let target_space = args.space_id.clone();
            let outcome = invoke_for_external_client(
                &self.app,
                policy,
                args.space_id,
                definition,
                Value::Object(args.parameters),
                Value::Object(args.input_snapshot),
                Value::Object(args.expected_revisions),
                args.idempotency_key,
            )
            .await?;
            let _ = tauri::Emitter::emit(
                &self.app,
                crate::foundation::tauri_events::SPACES_EXTERNAL_CHANGED,
                &target_space,
            );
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
            actions::ActionInvocationRequest {
                invocation_id,
                idempotency_key,
                grant_id: turn.grant_id.clone(),
                space_id: args.space_id,
                action_id: definition.id.into(),
                action_version: definition.version,
                parameters: Value::Object(args.parameters),
                input_snapshot: Value::Object(args.input_snapshot),
                expected_revisions: Value::Object(args.expected_revisions),
                parent_run_id: Some(turn.run_id.clone()),
            },
            "invoke_space_action",
        )
        .await
        .map_err(mcp_error)?;
        json_text(outcome)
    }
}

fn is_external_action_allowed(policy: &ExternalMcpPolicy, action: &SpaceActionDefinition) -> bool {
    action.impact == SpaceActionImpact::ReadOnly || policy.allows_write_action(action.id)
}

fn require_visible_action(
    action_id: &str,
    external: Option<&ExternalMcpPolicy>,
    media: discovery::ConfiguredMedia,
) -> Result<&'static SpaceActionDefinition, McpError> {
    let definition =
        discovery::require_on_demand_action(action_id, discovery::AgentSurface::DesktopMcp, media)
            .map_err(mcp_error)?;
    if let Some(policy) = external {
        if !is_external_action_allowed(policy, definition) {
            return Err(mcp_error(format!(
                "permission-denied: action {action_id} is not permitted for this MCP client"
            )));
        }
    }
    Ok(definition)
}

#[allow(clippy::too_many_arguments)]
async fn invoke_for_external_client(
    app: &AppHandle,
    policy: &ExternalMcpPolicy,
    space_id: String,
    definition: &'static SpaceActionDefinition,
    parameters: Value,
    input_snapshot: Value,
    expected_revisions: Value,
    idempotency_key: Option<String>,
) -> Result<actions::ActionInvocationOutcome, McpError> {
    let grant_id = authorization::ensure_external_agent_grant(
        app,
        &space_id,
        &policy.actor_id(),
        vec![definition.id.to_owned()],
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
    actions::invoke_with_app(
        app,
        actions::ActionInvocationRequest {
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
    .map_err(|error| mcp_error(error.to_string()))
}

pub(super) fn desktop_agent_action_ids(app: &AppHandle) -> Vec<String> {
    let media = discovery::ConfiguredMedia::from_app(app);
    actions::definitions()
        .iter()
        .filter(|action| discovery::is_agent_visible(action, media))
        .map(|action| action.id.to_owned())
        .collect()
}

#[cfg(test)]
mod tests;
