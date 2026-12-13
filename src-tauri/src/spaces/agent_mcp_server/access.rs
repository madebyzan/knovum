use rmcp::ErrorData as McpError;

use super::{authorization, mcp_error, session_mode::McpSessionMode, SpaceMcpServer};

impl SpaceMcpServer {
    pub(super) async fn authorize_read(&self, space_id: &str) -> Result<(), McpError> {
        match &self.mode {
            McpSessionMode::AgentTurn(turns) => {
                authorization::require_read(&self.app, &turns.current()?.grant_id, space_id)
                    .await
                    .map_err(mcp_error)
            }
            McpSessionMode::ExternalClient(policy) => {
                if !policy.allows_space(space_id) {
                    return Err(mcp_error(
                        "permission-denied: Space is outside this MCP client's authorized scope",
                    ));
                }
                crate::spaces::queries::knowledge_projection::require_active_space(
                    &self.app, space_id,
                )
                .await
                .map_err(mcp_error)
            }
        }
    }

    pub(super) async fn authorize_write(&self, space_id: &str) -> Result<(), McpError> {
        if let Some(policy) = self.mode.external_policy() {
            if !policy.allows_mutating_run_tool() {
                return Err(mcp_error(
                    "permission-denied: MCP client does not have write access",
                ));
            }
        }
        self.authorize_read(space_id).await
    }

    pub(super) fn require_space(&self, requested: &str) -> Result<(), McpError> {
        if let Some(policy) = self.mode.external_policy() {
            if !policy.allows_space(requested) {
                return Err(mcp_error(
                    "permission-denied: Space is outside this MCP client's authorized scope",
                ));
            }
            return Ok(());
        }
        if self
            .space_scope
            .as_deref()
            .is_none_or(|scope| scope == requested)
        {
            return Ok(());
        }
        Err(McpError::invalid_params(
            "This Agent session is scoped to a different Knovum Space",
            None,
        ))
    }

    pub(super) fn active_run_id(&self) -> Result<Option<String>, McpError> {
        match &self.mode {
            McpSessionMode::AgentTurn(turns) => Ok(Some(turns.current()?.run_id.clone())),
            McpSessionMode::ExternalClient(_) => Ok(None),
        }
    }

    pub(super) async fn authorize_run_control(
        &self,
        space_id: &str,
        run_id: &str,
    ) -> Result<(), McpError> {
        self.require_space(space_id)?;
        let turn = self.mode.require_turn()?;
        authorization::require_run_control(&self.app, &turn.grant_id, space_id, run_id)
            .await
            .map_err(mcp_error)
    }
}
