use serde_json::{json, Value};

mod action_dispatch;
pub(in crate::spaces::conversations) mod child;
mod image;
mod recorded;
mod routing;

use crate::{
    agent_runtime::protocol::tools::{AgentToolInvocation, AgentToolOutcome},
    spaces::{
        action_execution::{ActionInvocationOutcome, ActionInvocationRequest},
        actions::{RequestedModelTarget, SpaceActionDefinition},
        conversations::{
            execution::gateway::{tool_key, Gateway},
            tool_operations::{self, ToolTarget},
        },
        db,
    },
};
use knovum_extensions::contracts::AgentToolBinding;

pub(in crate::spaces::conversations) async fn invoke(
    context: &Gateway,
    call: AgentToolInvocation,
) -> Result<Value, String> {
    crate::spaces::conversations::execution::gateway::require_tool(
        &context.catalog,
        &call.name,
        &call.graph_namespace,
    )?;
    super::identity::ensure_active(&context.pool, &context.ids.run_id).await?;
    let source = &context
        .catalog
        .binding_by_wire_name
        .get(&call.name)
        .ok_or("agent-tool-not-selected")?
        .source;
    match source {
        AgentToolBinding::SpaceAction { .. } => {
            let definition = context.catalog.action(&call.name)?;
            let arguments = call.arguments.clone();
            execute_space_action(context, call, definition, arguments, None, None).await
        }
        AgentToolBinding::ListActions => {
            let value = match action_dispatch::list_actions(&context.app, call.arguments) {
                Ok(result) => json!({ "result": result }),
                Err(error) => tool_error_value(&error),
            };
            completed_outcome(value)
        }
        AgentToolBinding::QueryAction => {
            match action_dispatch::resolve_query(&context.app, call.arguments.clone()) {
                Ok((definition, arguments)) => {
                    execute_space_action(context, call, definition, arguments, None, None).await
                }
                Err(error) => completed_outcome(tool_error_value(&error)),
            }
        }
        AgentToolBinding::RunAction => {
            match action_dispatch::resolve_invocation(&context.app, call.arguments.clone()) {
                Ok(resolved) => {
                    execute_space_action(
                        context,
                        call,
                        resolved.definition,
                        resolved.parameters,
                        resolved.input_node_ids,
                        resolved.model_target,
                    )
                    .await
                }
                Err(error) => completed_outcome(tool_error_value(&error)),
            }
        }
        AgentToolBinding::Command => {
            let workspace = crate::spaces::agent_artifacts::workspace::builtin_agent_directory(
                &context.app,
                &context.request.space_id,
                &context.ids.conversation_id,
            )
            .map_err(|error| error.to_string())?;
            recorded::invoke(context, call, ToolTarget::Command { workspace }).await
        }
        AgentToolBinding::McpTool { .. }
        | AgentToolBinding::McpReadResource { .. }
        | AgentToolBinding::McpGetPrompt { .. } => {
            let tool = context
                .extensions
                .tools
                .iter()
                .find(|tool| tool.name == call.name)
                .ok_or("agent-mcp-tool-not-selected")?;
            let target = ToolTarget::Mcp {
                snapshot: &context.extensions,
                tool,
            };
            recorded::invoke(context, call, target).await
        }
    }
}

fn tool_error_value(error: &str) -> Value {
    json!({ "isError": true, "content": [{ "type": "text", "text": error }] })
}

fn completed_outcome(value: Value) -> Result<Value, String> {
    serde_json::to_value(AgentToolOutcome::Completed {
        value,
        media: Vec::new(),
    })
    .map_err(db::json_error)
}

async fn execute_space_action(
    context: &Gateway,
    call: AgentToolInvocation,
    definition: &'static SpaceActionDefinition,
    parameters: Value,
    input_node_ids: Option<Vec<String>>,
    requested_target: Option<RequestedModelTarget>,
) -> Result<Value, String> {
    if call.checkpoint_id.is_empty() {
        return Err("builtin-agent-tool-intent-not-durable".into());
    }
    let invocation_id = tool_key(
        &call.identity,
        &call.graph_namespace,
        &call.message_id,
        &call.tool_call_id,
        &call.name,
    );
    let _intent = tool_operations::concurrency::acquire(&context.app, &invocation_id).await;
    let admitted: Option<i64> = sqlx::query_scalar(
        "SELECT 1 FROM spaces_builtin_agent_tool_admissions WHERE id=$1 AND task_id=$2",
    )
    .bind(&invocation_id)
    .bind(&context.ids.task_id)
    .fetch_optional(&context.pool)
    .await
    .map_err(db::sql_error)?;
    admitted.ok_or("builtin-agent-tool-not-admitted")?;
    let target_selection =
        match routing::selection(context, definition, &invocation_id, requested_target).await {
            Ok(selection) => selection,
            Err(error) => return completed_outcome(tool_error_value(&error)),
        };
    let operation = tool_operations::local_actions::start_tool_call(
        &context.pool,
        tool_operations::local_actions::LocalActionOperationStart {
            task_id: Some(&context.ids.task_id),
            run_id: &context.ids.run_id,
            graph_namespace: Some(&call.graph_namespace),
            checkpoint_id: Some(&call.checkpoint_id),
            message_id: Some(&call.message_id),
            provider_call_id: &call.tool_call_id,
            wire_name: &call.name,
            action_id: definition.id,
            invocation_id: &invocation_id,
            arguments: &parameters,
            target_selection,
        },
    )
    .await?;
    let value = if let Some(value) = operation.output {
        value
    } else {
        let mut input_snapshot = input_node_ids
            .map(|ids| json!({"inputNodeIds": ids}))
            .unwrap_or_else(|| json!({}));
        if let Some(target) = operation.target_selection {
            input_snapshot["targets"] = json!({definition.id: target});
        }
        let outcome = match crate::spaces::action_execution::invoke_with_app(
            &context.app,
            ActionInvocationRequest {
                invocation_id: invocation_id.clone(),
                idempotency_key: invocation_id,
                grant_id: context.ids.grant_id.clone(),
                space_id: context.request.space_id.clone(),
                action_id: definition.id.into(),
                action_version: definition.version,
                parameters,
                input_snapshot,
                expected_revisions: Value::Null,
                parent_run_id: Some(context.ids.run_id.clone()),
            },
        )
        .await
        {
            Ok(outcome) => outcome,
            Err(error) => {
                let value = tool_error_value(&error.to_string());
                tool_operations::local_actions::complete_tool_call(
                    &context.pool,
                    &operation.id,
                    &value,
                )
                .await?;
                return completed_outcome(value);
            }
        };
        let value = match outcome {
            ActionInvocationOutcome::AcceptedRun { run_id } => {
                match child::observe(&context.pool, &run_id).await? {
                    Some(value) => value,
                    None => {
                        return serde_json::to_value(AgentToolOutcome::AwaitChild { run_id })
                            .map_err(db::json_error)
                    }
                }
            }
            outcome => serde_json::to_value(outcome).map_err(db::json_error)?,
        };
        tool_operations::local_actions::complete_tool_call(&context.pool, &operation.id, &value)
            .await?;
        value
    };
    let image_parts =
        image::read_node(&context.app, &context.target, definition.id, &value).await?;
    serde_json::to_value(AgentToolOutcome::Completed {
        value,
        media: image_parts,
    })
    .map_err(db::json_error)
}
