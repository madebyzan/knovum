use super::SpaceEditCommand;
use crate::spaces::structure::{RelationStyle, StructureLayout, StructureNode};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub(crate) struct SpaceEditSnapshotResponse {
    pub edit_revision: i64,
    pub structure: Vec<StructureNode>,
    pub layouts: Vec<StructureLayout>,
    pub relation_styles: Vec<RelationStyle>,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) struct ExecuteSpaceEditRequest {
    pub space_id: String,
    pub mutation_id: String,
    pub expected_edit_revision: i64,
    pub command: SpaceEditCommand,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) struct SpaceEditHistoryRequest {
    pub space_id: String,
    pub expected_edit_revision: i64,
}

#[derive(Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub(crate) struct SpaceEditHistoryReceipt {
    pub applied_at_revision: i64,
    pub selection_suggestion: Vec<String>,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize, ts_rs::TS)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) enum FieldUpdate<T> {
    #[default]
    Keep,
    Set {
        value: T,
    },
    Clear,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) struct SpacePoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) struct SpaceRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "lowercase")]
#[ts(export_to = "spaces/")]
pub(crate) enum AlignmentEdge {
    Left,
    Center,
    Right,
    Top,
    Middle,
    Bottom,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "lowercase")]
#[ts(export_to = "spaces/")]
pub(crate) enum DistributionAxis {
    Horizontal,
    Vertical,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "lowercase")]
#[ts(export_to = "spaces/")]
pub(crate) enum ReorderDirection {
    Front,
    Forward,
    Backward,
    Back,
}

/// How `structure.auto-layout` packs its roots: one row, one column, or the table closest to a
/// square (Tidy up).
#[derive(Clone, Copy, Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "lowercase")]
#[ts(export_to = "spaces/")]
pub(crate) enum AutoLayoutFlow {
    Row,
    Column,
    Grid,
}

/// Ordering strategy used by `structure.auto-layout` when assigning roots into packed cells.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub(crate) enum AutoLayoutOrder {
    /// Sort roots by visual top-to-bottom, left-to-right reading order (canvas selection Tidy up).
    #[default]
    ReadingOrder,
    /// Preserve the exact order of `rootIds` supplied by the caller.
    Explicit,
}

#[derive(Clone, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) struct SpaceEditReceipt {
    pub mutation_id: String,
    pub applied_at_revision: i64,
    pub selection_suggestion: Vec<String>,
}
