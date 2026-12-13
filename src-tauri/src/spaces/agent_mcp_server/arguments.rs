use rmcp::schemars::{self, JsonSchema};
use serde::Deserialize;
use serde_json::{Map, Value};

use crate::spaces::actions::RequestedModelTarget;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct ListNodesArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Zero-based pagination offset (default `0`).
    #[serde(default)]
    pub(super) offset: i64,
    /// Page size (`1`–`100`, default `40`).
    #[serde(default = "default_list_limit")]
    pub(super) limit: i64,
    /// Optional node kind filter (e.g. `markdown`, `note`, `image`, `website`, `pdf`, `code`, `video`, `file`, `object`).
    #[serde(default)]
    pub(super) kind: Option<String>,
    /// Optional exact tag filter.
    #[serde(default)]
    pub(super) tag: Option<String>,
    /// Optional Section ID filter returning nodes inside that Section.
    #[serde(default)]
    pub(super) section_id: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct SearchNodesArgs {
    /// Single target Space ID (mutually exclusive with `spaceIds`). Omit both to search across all authorized Spaces (or the scoped Space in a desktop Agent turn).
    #[serde(default)]
    pub(super) space_id: Option<String>,
    /// Multiple target Space IDs for cross-Space search (mutually exclusive with `spaceId`).
    #[serde(default)]
    pub(super) space_ids: Option<Vec<String>>,
    /// Hybrid semantic + keyword query (supports `|` OR branches). Optional when `url` is provided.
    #[serde(default)]
    pub(super) query: Option<String>,
    /// Optional URL to find canonical/normalized duplicate `website` nodes.
    #[serde(default)]
    pub(super) url: Option<String>,
    /// Maximum results (`1`–`100`, default `20`).
    #[serde(default = "default_search_limit")]
    pub(super) limit: i64,
    /// Optional node ID filter.
    #[serde(default)]
    pub(super) node_ids: Option<Vec<String>>,
    /// Optional chunk role filter (e.g. `summary`, `chapter`, `body`, `transcript`).
    #[serde(default)]
    pub(super) roles: Option<Vec<String>>,
    /// Optional node kind filter.
    #[serde(default)]
    pub(super) kind: Option<String>,
    /// Optional exact tag filter.
    #[serde(default)]
    pub(super) tag: Option<String>,
    /// Optional Section ID filter (single-Space search only).
    #[serde(default)]
    pub(super) section_id: Option<String>,
    /// Output mode: `passages` (default) or `nodes`.
    #[serde(default)]
    pub(super) mode: crate::spaces::queries::knowledge_projection::SearchOutputMode,
    /// When `true` and `query` is provided, also return matching structured Knowledge Graph objects.
    #[serde(default)]
    pub(super) include_objects: bool,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct NodeArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Target node ID.
    pub(super) node_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct NodeChunksArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Target node ID.
    pub(super) node_id: String,
    /// Optional chunk role filter (e.g. `summary`, `chapter`, `body`, `transcript`).
    #[serde(default)]
    pub(super) role: Option<String>,
    /// Zero-based chunk pagination offset (default `0`).
    #[serde(default)]
    pub(super) offset: i64,
    /// Maximum chunks to return (default `50`).
    #[serde(default = "default_chunk_limit")]
    pub(super) limit: i64,
    /// Center window around this chunk ID instead of paginating from `offset`.
    #[serde(default)]
    pub(super) around_chunk_id: Option<String>,
    /// Number of neighboring chunks before and after `aroundChunkId`.
    #[serde(default)]
    pub(super) context_chunks: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StructureArgs {
    /// Target Space ID.
    pub(super) space_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct AssetArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Target node ID.
    pub(super) node_id: String,
    /// Asset revision returned by `read_node`.
    pub(super) asset_revision: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct ListActionsArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Optional domain category filter (`content`, `structure`, `knowledge`, `generation`).
    #[serde(default)]
    pub(super) category: Option<String>,
    /// When `true`, include full `parametersSchema` in each returned Action entry.
    #[serde(default)]
    pub(super) include_schemas: bool,
    /// Inspect one exact Action's full specification and parameter schema.
    #[serde(default)]
    pub(super) action_id: Option<String>,
    /// Inspect multiple exact Actions' full specifications in one call.
    #[serde(default)]
    pub(super) action_ids: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct QueryActionArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Read-only on-demand Space Action ID (kebab-case).
    pub(super) action_id: String,
    /// Action parameters matching `parametersSchema` from `list_actions`.
    #[serde(default)]
    pub(super) parameters: Map<String, Value>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct RunActionArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Mutating or generative on-demand Space Action ID (kebab-case).
    pub(super) action_id: String,
    /// Action parameters matching `parametersSchema` from `list_actions`.
    pub(super) parameters: Map<String, Value>,
    /// Optional caller-supplied idempotency key for safe retries.
    #[serde(default)]
    pub(super) idempotency_key: Option<String>,
    /// Optional exact source node IDs in primary-first order when the Action accepts inputs.
    #[serde(default)]
    pub(super) input_node_ids: Option<Vec<String>>,
    /// Optional non-default model override from `list-ai-models` for routed media generation Actions.
    #[serde(default)]
    pub(super) model_target: Option<RequestedModelTarget>,
    /// Optional advanced input snapshot metadata.
    #[serde(default)]
    pub(super) input_snapshot: Map<String, Value>,
    /// Optional expected revision guards for optimistic concurrency.
    #[serde(default)]
    pub(super) expected_revisions: Map<String, Value>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct GetRunArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Durable Run ID returned by `run_action`.
    pub(super) run_id: String,
    /// When `true`, include incremental Run events after `afterSequence`.
    #[serde(default)]
    pub(super) include_events: bool,
    /// Sequence cursor for incremental Run events (default `0`).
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
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct ControlRunArgs {
    /// Target Space ID.
    pub(super) space_id: String,
    /// Durable Run ID to control.
    pub(super) run_id: String,
    /// Lifecycle command (`pause`, `resume`, `cancel`, `retry`).
    pub(super) command: RunControlCommand,
    /// Optional step IDs when retrying specific failed steps.
    #[serde(default)]
    pub(super) step_ids: Vec<String>,
}

fn default_list_limit() -> i64 {
    40
}
fn default_search_limit() -> i64 {
    20
}
fn default_chunk_limit() -> i64 {
    50
}
