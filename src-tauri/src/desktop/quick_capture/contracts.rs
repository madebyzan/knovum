use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "core/")]
pub(crate) struct QuickCaptureOpenedPayload {
    pub(crate) source_app: Option<String>,
    pub(crate) shortcut: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "core/")]
pub(crate) struct QuickCaptureNavigatePayload {
    pub(crate) space_id: Option<String>,
    pub(crate) node_id: Option<String>,
    pub(crate) open_inbox: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "core/")]
pub(crate) enum QuickCaptureHideFocus {
    Restore,
    Preserve,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "core/")]
pub(crate) enum BlurGuardState {
    Active,
    Inactive,
}
