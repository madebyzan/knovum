pub(in crate::spaces::agent_mcp_server) mod catalog_projection;
mod proxy;
mod resource_requests;
mod skills;

use rmcp::{
    model::{CallToolRequestParams, CallToolResponse, ListToolsResult, Tool},
    service::RequestContext,
    ErrorData, RoleServer,
};

use super::{session_mode::McpSessionMode, SpaceMcpServer};

impl SpaceMcpServer {
    pub(super) fn is_builtin_tool_allowed(&self, name: &str) -> bool {
        match &self.mode {
            McpSessionMode::AgentTurn(turns) => {
                if self.space_scope.is_some() && name == "list_spaces" {
                    return false;
                }
                if turns.catalog().skills.is_empty() && matches!(name, "list_skills" | "read_skill")
                {
                    return false;
                }
                true
            }
            McpSessionMode::ExternalClient(policy) => match name {
                "list_spaces" | "list_nodes" | "search_nodes" | "read_node"
                | "read_node_chunks" | "get_structure" | "list_actions" | "query_action" => true,
                "run_action" => policy.allows_mutating_run_tool(),
                "get_run" => policy.allows_durable_observation(),
                _ => false,
            },
        }
    }

    pub(super) fn extension_tools(&self) -> Vec<Tool> {
        let Some(catalog) = self.mode.catalog() else {
            return Vec::new();
        };
        catalog
            .tools
            .iter()
            .map(|tool| {
                Tool::new(
                    tool.name.clone(),
                    tool.description.clone(),
                    std::sync::Arc::new(
                        tool.input_schema
                            .as_object()
                            .expect("validated tool input schema")
                            .clone(),
                    ),
                )
            })
            .collect()
    }

    pub(super) async fn dispatch_tool(
        &self,
        request: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        if self
            .mode
            .catalog()
            .is_some_and(|catalog| catalog.tools.iter().any(|tool| tool.name == request.name))
        {
            return proxy::invoke(self, request, context).await;
        }
        if !self.is_builtin_tool_allowed(request.name.as_ref()) {
            return Err(ErrorData::invalid_request(
                format!(
                    "Tool '{}' is not permitted in this MCP session",
                    request.name
                ),
                None,
            ));
        }
        let call = rmcp::handler::server::tool::ToolCallContext::new(self, request, context);
        Self::tool_router().call(call).await
    }

    pub(super) fn tool_listing(&self) -> ListToolsResult {
        let mut tools: Vec<Tool> = Self::tool_router()
            .list_all()
            .into_iter()
            .filter(|tool| self.is_builtin_tool_allowed(tool.name.as_ref()))
            .collect();
        if matches!(self.mode, McpSessionMode::AgentTurn(_)) {
            tools.extend(self.extension_tools());
        }
        ListToolsResult::with_all_items(tools)
    }
}

#[cfg(test)]
mod tests;
