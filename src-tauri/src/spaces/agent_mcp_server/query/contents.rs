use rmcp::ErrorData as McpError;
use tauri::AppHandle;

use super::super::support::{json_text, mcp_error};
use super::acquire_reader;
use crate::spaces::agent_mcp_server::arguments::ContentsArgs;
use crate::spaces::queries::knowledge_projection;

pub(in crate::spaces::agent_mcp_server) async fn list_space_resources(
    app: &AppHandle,
    args: ContentsArgs,
) -> Result<String, McpError> {
    let mut reader = acquire_reader(app).await?;
    let page =
        knowledge_projection::list_contents(&mut reader, &args.space_id, args.offset, args.limit)
            .await
            .map_err(mcp_error)?;
    json_text(page)
}
