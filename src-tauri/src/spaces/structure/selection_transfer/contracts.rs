use serde::{Deserialize, Serialize};

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export_to = "spaces/")]
pub enum CrossSpaceDependencyPolicy {
    /// Refuse moving nodes when an asserted relation or provenance would span two Spaces.
    #[default]
    RejectSplit,
    /// Sever asserted relations and provenance whose other endpoints remain in the source Space,
    /// while preserving dependencies whose endpoints all move together.
    SeverCrossing,
}

#[derive(Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct TransferSelectionRequest {
    pub source_space_id: String,
    pub mutation_id: String,
    pub target_space_id: String,
    pub root_structure_node_ids: Vec<String>,
    pub target_parent_id: Option<String>,
    pub target_order: u32,
    pub expected_source_edit_revision: i64,
    pub expected_target_edit_revision: i64,
    #[serde(default)]
    pub dependency_policy: CrossSpaceDependencyPolicy,
}

#[derive(Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct TransferSelectionResponse {
    pub moved_node_ids: Vec<String>,
    pub moved_structure_node_ids: Vec<String>,
    pub source_edit_revision: i64,
    pub target_edit_revision: i64,
}
