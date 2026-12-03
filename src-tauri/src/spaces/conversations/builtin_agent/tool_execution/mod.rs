use serde_json::{json, Value};

pub(in crate::spaces::conversations) mod child;
mod image;
mod meta;
mod recorded;
mod routing;

use crate::{
    agent_runtime::protocol::tools::{AgentToolInvocation, AgentToolOutcome},
    extensions::contracts::AgentToolBinding,
    spaces::{
        actions::{self, ActionInvocationOutcome, ActionInvocationRequest, SpaceActionDefinition},
        conversations::{
            execution::gateway::{tool_key, Gateway},
            tool_operations::{self, ToolTarget},
        },
        db,
    },
};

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
            execute_space_action(context, call, definition, arguments).await
        }
        AgentToolBinding::ListSpaceActions => {
            let value = match meta::list_space_actions(&context.app, call.arguments) {
                Ok(result) => json!({ "result": result }),
                Err(error) => {
                    json!({ "isError": true, "content": [{ "type": "text", "text": error }] })
                }
            };
            serde_json::to_value(AgentToolOutcome::Completed {
                value,
                media: Vec::new(),
            })
            .map_err(db::json_error)
        }
        AgentToolBinding::QuerySpaceAction => {
            match meta::resolve_query(&context.app, call.arguments.clone()) {
                Ok((definition, arguments)) => {
                    execute_space_action(context, call, definition, arguments).await
                }
                Err(error) => serde_json::to_value(AgentToolOutcome::Completed {
                    value: json!({ "isError": true, "content": [{ "type": "text", "text": error }] }),
                    media: Vec::new(),
                })
                .map_err(db::json_error),
            }
        }
        AgentToolBinding::InvokeSpaceAction => {
            match meta::resolve_invocation(&context.app, call.arguments.clone()) {
                Ok((definition, arguments)) => {
                    execute_space_action(context, call, definition, arguments).await
                }
                Err(error) => serde_json::to_value(AgentToolOutcome::Completed {
                    value: json!({ "isError": true, "content": [{ "type": "text", "text": error }] }),
                    media: Vec::new(),
                })
                .map_err(db::json_error),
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

async fn execute_space_action(
    context: &Gateway,
    call: AgentToolInvocation,
    definition: &'static SpaceActionDefinition,
    arguments: Value,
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
    let requested_target = routing::parse_requested_target(&arguments)?;
    let target_selection =
        routing::selection(context, definition, &invocation_id, requested_target).await?;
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
            arguments: &arguments,
            target_selection,
        },
    )
    .await?;
    let value = if let Some(value) = operation.output {
        value
    } else {
        let mut parameters = arguments;
        if let Some(values) = parameters.as_object_mut() {
            values.remove("modelTarget");
        }
        let mut input_snapshot = parameters
            .as_object_mut()
            .and_then(|values| values.remove("inputNodeIds"))
            .map(|ids| json!({"inputNodeIds":ids}))
            .unwrap_or_else(|| json!({}));
        if let Some(target) = operation.target_selection {
            input_snapshot["targets"] = json!({definition.id: target});
        }
        let outcome = match actions::invoke_with_app(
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
                let value =
                    json!({"isError":true,"content":[{"type":"text","text":error.to_string()}]});
                tool_operations::local_actions::complete_tool_call(
                    &context.pool,
                    &operation.id,
                    &value,
                )
                .await?;
                return serde_json::to_value(AgentToolOutcome::Completed {
                    value,
                    media: Vec::new(),
                })
                .map_err(db::json_error);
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
