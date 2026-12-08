use std::collections::BTreeSet;

use rmcp::ErrorData as McpError;
use tauri::AppHandle;

use super::super::support::{json_text, mcp_error};
use crate::spaces::queries::knowledge_projection;

pub(in crate::spaces::agent_mcp_server) async fn list_spaces(
    app: &AppHandle,
    space_scope: Option<&str>,
) -> Result<String, McpError> {
    json_text(
        knowledge_projection::list_spaces(app, space_scope)
            .await
            .map_err(mcp_error)?,
    )
}

pub(in crate::spaces::agent_mcp_server) async fn list_allowed_spaces(
    app: &AppHandle,
    allowed_space_ids: Option<&BTreeSet<String>>,
) -> Result<String, McpError> {
    json_text(
        knowledge_projection::list_allowed_spaces(app, allowed_space_ids)
            .await
            .map_err(mcp_error)?,
    )
}
