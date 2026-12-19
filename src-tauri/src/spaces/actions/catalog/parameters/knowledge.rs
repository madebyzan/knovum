use schemars::JsonSchema;
use serde::Deserialize;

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

pub(crate) use crate::spaces::knowledge::provenance::ReviewProvenanceParameters;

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
