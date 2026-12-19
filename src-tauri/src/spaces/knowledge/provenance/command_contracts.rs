use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProvenanceInput {
    pub(super) id: String,
    pub(super) space_id: String,
    pub(super) target_kind: String,
    pub(super) target_id: String,
    pub(super) source_node_id: String,
    pub(super) locator: Value,
    pub(super) source_revision: String,
    pub(super) quote: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeEventRequest {
    pub(super) space_id: String,
    pub(super) entity_kind: Option<String>,
    pub(super) entity_id: Option<String>,
    pub(super) limit: i64,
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
