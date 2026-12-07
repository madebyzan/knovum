use rmcp::ErrorData as McpError;
use tauri::AppHandle;

use super::super::support::{json_text, mcp_error};
use super::{acquire_reader, number_if_present};
use crate::spaces::agent_mcp_server::arguments::NodeChunksArgs;
use crate::spaces::knowledge::grounding::Reading;
use crate::spaces::queries::knowledge_projection::{self, ChunkReadFilter};

pub(in crate::spaces::agent_mcp_server) async fn read_node_chunks(
    app: &AppHandle,
    run_id: Option<&str>,
    args: NodeChunksArgs,
) -> Result<String, McpError> {
    let mut reader = acquire_reader(app).await?;
    let mut value = knowledge_projection::load_node_chunks(
        &mut reader,
        &args.space_id,
        &args.node_id,
        ChunkReadFilter {
            role: args.role,
            offset: args.offset,
            limit: args.limit,
            around_chunk_id: args.around_chunk_id,
            context_chunks: args.context_chunks,
        },
    )
    .await
    .map_err(mcp_error)?;
    drop(reader);
    if let Some(run_id) = run_id {
        number_if_present(app, run_id, Reading::Node, &mut value).await?;
    }
    json_text(value)
}
