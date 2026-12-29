use serde_json::Value;

use knovum_ai::{contracts::ExecutionCapability, contracts::ModelExecutionTarget};

pub(super) async fn read_node(
    app: &tauri::AppHandle,
    target: &ModelExecutionTarget,
    action_id: &str,
    outcome: &Value,
) -> Result<Vec<crate::agent_runtime::protocol::messages::AgentContentPart>, String> {
    let node = &outcome["projection"];
    if action_id != "read-node" || node["kind"] != "image" {
        return Ok(Vec::new());
    }
    if !target.supports(ExecutionCapability::VisionUnderstanding) {
        return Ok(Vec::new());
    }
    let Some(revision) = node["assetRevision"].as_str() else {
        return Ok(Vec::new());
    };
    let asset = crate::spaces::assets::resolved_node_asset::resolve(app, node, revision).await?;
    let image = super::super::context::image_input_from_file(
        &asset.path,
        target.allows_public_media_upload(),
    )
    .await?;
    Ok(vec![image])
}
