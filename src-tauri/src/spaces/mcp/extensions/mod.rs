pub(in crate::spaces::mcp) mod catalog_projection;
mod proxy;
mod resource_requests;
mod skills;
use super::SpaceMcpServer;
use rmcp::{
    model::{CallToolRequestParams, CallToolResponse, ListToolsResult, Tool},
    service::RequestContext,
    ErrorData, RoleServer,
};

impl SpaceMcpServer {
    pub(super) fn extension_tools(&self) -> Vec<Tool> {
        self.turns
            .catalog()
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
        if !self.tools.offers(&request.name) {
            return Err(ErrorData::invalid_params(
                "This Knovum tool is outside the client's authorization",
                None,
            ));
        }
        if self
            .turns
            .catalog()
            .tools
            .iter()
            .any(|tool| tool.name == request.name)
        {
            return proxy::invoke(self, request, context).await;
        }
        let call = rmcp::handler::server::tool::ToolCallContext::new(self, request, context);
        Self::tool_router().call(call).await
    }
    pub(super) fn tool_listing(&self) -> ListToolsResult {
        let has_skills = !self.turns.catalog().skills.is_empty();
        let space_scoped = self.space_scope.is_some();
        let mut tools: Vec<Tool> = Self::tool_router()
            .list_all()
            .into_iter()
            .filter(|tool| {
                let name = tool.name.as_ref();
                if !self.tools.offers(name) {
                    return false;
                }
                if space_scoped && name == "list_spaces" {
                    return false;
                }
                if !has_skills && matches!(name, "list_selected_skills" | "read_selected_skill") {
                    return false;
                }
                true
            })
            .collect();
        tools.extend(self.extension_tools());
        ListToolsResult::with_all_items(tools)
    }
}

#[cfg(test)]
mod tests;
