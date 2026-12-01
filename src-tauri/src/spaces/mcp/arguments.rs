use rmcp::schemars::{self, JsonSchema};
use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct SearchArgs {
    pub(super) space_id: String,
    pub(super) query: String,
    #[serde(default = "default_limit")]
    pub(super) limit: i64,
    #[serde(default)]
    pub(super) node_ids: Option<Vec<String>>,
    #[serde(default)]
    pub(super) roles: Option<Vec<String>>,
    #[serde(default)]
    pub(super) mode: crate::spaces::queries::knowledge_projection::SearchOutputMode,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct NodeArgs {
    pub(super) space_id: String,
    pub(super) node_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct NodeChunksArgs {
    pub(super) space_id: String,
    pub(super) node_id: String,
    #[serde(default)]
    pub(super) role: Option<String>,
    #[serde(default)]
    pub(super) offset: i64,
    #[serde(default = "default_chunk_limit")]
    pub(super) limit: i64,
    #[serde(default)]
    pub(super) around_chunk_id: Option<String>,
    #[serde(default)]
    pub(super) context_chunks: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct AssetArgs {
    pub(super) space_id: String,
    pub(super) node_id: String,
    pub(super) asset_revision: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct ContentsArgs {
    pub(super) space_id: String,
    pub(super) offset: i64,
    pub(super) limit: i64,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct ListActionsArgs {
    pub(super) space_id: String,
    #[serde(default)]
    pub(super) category: Option<String>,
    #[serde(default)]
    pub(super) include_schemas: bool,
    #[serde(default)]
    pub(super) action_id: Option<String>,
    #[serde(default)]
    pub(super) action_ids: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct QueryActionArgs {
    pub(super) space_id: String,
    pub(super) action_id: String,
    #[serde(default)]
    pub(super) parameters: Map<String, Value>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct InvokeActionArgs {
    pub(super) space_id: String,
    pub(super) action_id: String,
    pub(super) parameters: Map<String, Value>,
    #[serde(default)]
    pub(super) idempotency_key: Option<String>,
    #[serde(default)]
    pub(super) input_snapshot: Map<String, Value>,
    #[serde(default)]
    pub(super) expected_revisions: Map<String, Value>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct GetRunArgs {
    pub(super) space_id: String,
    pub(super) run_id: String,
    #[serde(default)]
    pub(super) include_events: bool,
    #[serde(default)]
    pub(super) after_sequence: i64,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub(super) enum RunControlCommand {
    Pause,
    Resume,
    Cancel,
    Retry,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct ControlRunArgs {
    pub(super) space_id: String,
    pub(super) run_id: String,
    pub(super) command: RunControlCommand,
    #[serde(default)]
    pub(super) step_ids: Vec<String>,
}

fn default_limit() -> i64 {
    30
}
fn default_chunk_limit() -> i64 {
    50
}
