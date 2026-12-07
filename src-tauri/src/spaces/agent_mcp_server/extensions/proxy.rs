use super::super::{support::mcp_error, SpaceMcpServer};
use crate::spaces::{
    conversations::tool_operations::{self, ToolInvocation, ToolInvocationOutcome, ToolTarget},
    db, runs,
};
use rmcp::{
    model::{CallToolRequestParams, CallToolResponse, CallToolResult},
    service::RequestContext,
    ErrorData, RoleServer,
};

pub(super) async fn invoke(
    server: &SpaceMcpServer,
    request: CallToolRequestParams,
    context: RequestContext<RoleServer>,
) -> Result<CallToolResponse, ErrorData> {
    let name = request.name.into_owned();
    let arguments = serde_json::Value::Object(request.arguments.unwrap_or_default());
    let value = invoke_value(server, &name, arguments, context).await?;
    let tool_output = if value.get("content").is_some() {
        serde_json::from_value::<CallToolResult>(value)
            .map_err(|error| mcp_error(error.to_string()))?
    } else {
        CallToolResult::success(vec![rmcp::model::ContentBlock::text(
            serde_json::to_string(&value).map_err(|error| mcp_error(error.to_string()))?,
        )])
    };
    Ok(CallToolResponse::Complete(tool_output))
}

pub(super) async fn invoke_value(
    server: &SpaceMcpServer,
    name: &str,
    arguments: serde_json::Value,
    context: RequestContext<RoleServer>,
) -> Result<serde_json::Value, ErrorData> {
    let turn = server.mode.require_turn()?;
    let snapshot = &turn.extensions;
    let tool = snapshot
        .tools
        .iter()
        .find(|tool| tool.name == name)
        .ok_or_else(|| mcp_error("MCP tool not selected"))?;
    let pool = db::pool(&server.app).await.map_err(mcp_error)?;
    let (session_id, turn_id) =
        crate::spaces::external_conversations::active_turn_for_run(pool, &turn.run_id)
            .await
            .map_err(mcp_error)?;
    let call_id =
        serde_json::to_string(&context.id).map_err(|error| mcp_error(error.to_string()))?;
    let intent = format!("acp:{session_id}:{turn_id}:{call_id}");
    loop {
        let outcome = tool_operations::invoke(
            &server.app,
            pool,
            ToolInvocation {
                run_id: &turn.run_id,
                intent_id: &intent,
                call_id: &call_id,
                task_id: None,
                graph_namespace: None,
                checkpoint_id: None,
                message_id: None,
                tool: ToolTarget::Mcp { snapshot, tool },
                arguments: arguments.clone(),
            },
        )
        .await
        .map_err(mcp_error)?;
        match outcome {
            ToolInvocationOutcome::Completed(value) => return Ok(value),
            ToolInvocationOutcome::AwaitUser {
                operation_id,
                reason,
            } => {
                runs::enter_intervention_wait(pool, &turn.run_id, reason)
                    .await
                    .map_err(mcp_error)?;
                tokio::select! {
                    tool_output = tool_operations::intervention::wait(pool, &turn.run_id, &operation_id) => tool_output.map_err(mcp_error)?,
                    _ = context.ct.cancelled() => return Err(mcp_error("external Agent request cancelled")),
                }
                runs::resume_from_intervention_wait(pool, &turn.run_id)
                    .await
                    .map_err(mcp_error)?;
            }
        }
    }
}
