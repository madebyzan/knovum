use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct KnowledgeChangesParameters {
    pub(crate) operations: Vec<crate::spaces::knowledge::contracts::change::KnowledgeChange>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RelationsParameters {
    #[serde(default)]
    pub(crate) node_id: Option<String>,
    #[serde(default)]
    pub(crate) kind: Option<String>,
    #[serde(default = "default_relation_limit")]
    #[schemars(range(min = 1, max = 200))]
    pub(crate) limit: u8,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ProvenanceParameters {
    #[schemars(length(min = 1))]
    pub(crate) target_kind: String,
    #[schemars(length(min = 1))]
    pub(crate) target_id: String,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct KnowledgeEventsParameters {
    #[serde(default)]
    pub(crate) entity_kind: Option<String>,
    #[serde(default)]
    pub(crate) entity_id: Option<String>,
    #[serde(default = "default_event_limit")]
    #[schemars(range(min = 1, max = 200))]
    pub(crate) limit: u8,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RelationPathParameters {
    #[schemars(length(min = 1))]
    pub(crate) source_id: String,
    #[schemars(length(min = 1))]
    pub(crate) target_id: String,
    #[serde(default = "default_path_depth")]
    #[schemars(range(min = 1, max = 12))]
    pub(crate) max_depth: u8,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct KnowledgeHealthParameters {
    /// Optional issue kind filter (`unsupported-claim`, `contradicted-claim`, `ungrounded-evidence`, `answered-open-question`, `stale-provenance`).
    #[serde(default)]
    #[schemars(length(min = 1, max = 64))]
    pub(crate) kind: Option<String>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ProvenanceReviewDecision {
    /// Confirm the provenance still holds against the source node's current revision (supersedes stale record with a fresh active record).
    Reverify,
    /// Mark the provenance record as invalidated.
    Invalidate,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ReviewProvenanceParameters {
    /// Active provenance record ID to review (from `list-provenance` or `list-knowledge-health`).
    #[schemars(length(min = 1, max = 128))]
    pub(crate) provenance_id: String,
    /// Review decision: `reverify` or `invalidate`.
    pub(crate) decision: ProvenanceReviewDecision,
    /// Optional updated quote when `decision` is `reverify` (omit to keep the existing quote).
    #[serde(default)]
    #[schemars(length(min = 1, max = 64_000))]
    pub(crate) quote: Option<String>,
    /// Optional review rationale stored in the audit event.
    #[serde(default)]
    #[schemars(length(min = 1, max = 1024))]
    pub(crate) reason: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct AiModelsParameters {
    #[serde(default)]
    pub(crate) capability: Option<crate::ai::contracts::ExecutionCapability>,
}

fn default_relation_limit() -> u8 {
    50
}

fn default_event_limit() -> u8 {
    30
}

fn default_path_depth() -> u8 {
    6
}
