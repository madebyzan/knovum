use rmcp::ErrorData as McpError;
use tauri::AppHandle;

use super::super::arguments::StructureArgs;
use super::super::{json_text, mcp_error};
use super::acquire_reader;
use crate::spaces::queries::knowledge_projection;

pub(in crate::spaces::agent_mcp_server) async fn get_structure(
    app: &AppHandle,
    args: StructureArgs,
) -> Result<String, McpError> {
    let mut reader = acquire_reader(app).await?;
    let overview = knowledge_projection::load_structure_overview(&mut reader, &args.space_id)
        .await
        .map_err(mcp_error)?;
    json_text(overview)
}
