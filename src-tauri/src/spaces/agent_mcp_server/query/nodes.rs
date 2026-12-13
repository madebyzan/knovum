use rmcp::ErrorData as McpError;
use tauri::AppHandle;

use super::super::{json_text, mcp_error};
use super::acquire_reader;
use crate::spaces::agent_mcp_server::arguments::ListNodesArgs;
use crate::spaces::queries::knowledge_projection::{self, NodeListFilter};

pub(in crate::spaces::agent_mcp_server) async fn list_nodes(
    app: &AppHandle,
    args: ListNodesArgs,
) -> Result<String, McpError> {
    let mut reader = acquire_reader(app).await?;
    let page = knowledge_projection::list_nodes(
        &mut reader,
        &args.space_id,
        &NodeListFilter {
            offset: args.offset,
            limit: args.limit,
            kind: args.kind,
            tag: args.tag,
            section_id: args.section_id,
        },
    )
    .await
    .map_err(mcp_error)?;
    json_text(page)
}
