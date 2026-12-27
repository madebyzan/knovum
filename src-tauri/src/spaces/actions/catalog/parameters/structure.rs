use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::spaces::structure::edit_contract::AutoLayoutFlow;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ArrangeLayoutMode {
    Grid,
    Row,
    Column,
}

impl ArrangeLayoutMode {
    pub(crate) const fn to_auto_layout_flow(self) -> AutoLayoutFlow {
        match self {
            Self::Grid => AutoLayoutFlow::Grid,
            Self::Row => AutoLayoutFlow::Row,
            Self::Column => AutoLayoutFlow::Column,
        }
    }
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CreateSectionParameters {
    /// Section title (1–512 characters).
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: String,
    /// Optional domain node IDs to wrap immediately inside the new Section (omit to create an auto-placed empty Section).
    #[serde(default)]
    #[schemars(length(max = 64))]
    pub(crate) node_ids: Option<Vec<String>>,
    /// Enable automatic flowing grid layout inside this Section (default `false`).
    #[serde(default)]
    pub(crate) auto_layout: bool,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct UpdateSectionParameters {
    /// Target Section ID from `get_structure`.
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: String,
    /// Optional new Section title.
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Optional collapsed state.
    #[serde(default)]
    pub(crate) collapsed: Option<bool>,
    /// Optional auto-layout mode toggle.
    #[serde(default)]
    pub(crate) auto_layout: Option<bool>,
    /// When `true`, resizes the Section frame tightly around its current children (fails if empty).
    #[serde(default)]
    pub(crate) fit: Option<bool>,
    /// Optional canvas lock state (`true` to lock, `false` to unlock).
    #[serde(default)]
    pub(crate) locked: Option<bool>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct DissolveSectionParameters {
    /// Target Section ID to dissolve while preserving all child nodes on the root canvas.
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: String,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct MoveNodesToSectionParameters {
    /// Domain node IDs in the current Space to move.
    #[schemars(length(min = 1, max = 64))]
    pub(crate) node_ids: Vec<String>,
    /// Target Section ID to move nodes into (grid-aware placement + auto-fit), or `null` to move nodes out to the root canvas.
    #[serde(default)]
    pub(crate) section_id: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CreateGroupParameters {
    /// Group title (1–512 characters).
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: String,
    /// Two or more sibling domain node IDs sharing the same direct parent (root or same Section).
    #[schemars(length(min = 2, max = 64))]
    pub(crate) node_ids: Vec<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct UpdateGroupParameters {
    /// Target Group ID from `get_structure`.
    #[schemars(length(min = 1, max = 128))]
    pub(crate) group_id: String,
    /// Optional new Group title.
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Optional canvas lock state (`true` to lock, `false` to unlock).
    #[serde(default)]
    pub(crate) locked: Option<bool>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct DissolveGroupParameters {
    /// Target Group ID to dissolve while preserving all member nodes under the Group's parent.
    #[schemars(length(min = 1, max = 128))]
    pub(crate) group_id: String,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ArrangeNodesParameters {
    /// Two or more sibling domain node IDs to arrange (in caller order). Mutually exclusive with `sectionId` and `sectionIds`.
    #[serde(default)]
    #[schemars(length(min = 2, max = 64))]
    pub(crate) node_ids: Option<Vec<String>>,
    /// Section ID whose direct children should be arranged (and frame auto-fitted). Mutually exclusive with `nodeIds` and `sectionIds`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: Option<String>,
    /// Two or more sibling Section IDs to arrange on the root canvas in exact caller order (e.g. `mode: "row"` to place Sections left-to-right without overlap). Mutually exclusive with `nodeIds` and `sectionId`.
    #[serde(default)]
    #[schemars(length(min = 2, max = 64))]
    pub(crate) section_ids: Option<Vec<String>>,
    /// Layout mode (`grid`, `row`, or `column`).
    pub(crate) mode: ArrangeLayoutMode,
    /// Optional spacing gap in canvas units (defaults to `48` on root canvas or `32` inside a Section).
    #[serde(default)]
    #[schemars(range(min = 0.0, max = 1000.0))]
    pub(crate) gap: Option<f64>,
}
