use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceBrowserAction {
    Back,
    Forward,
    Reload,
    Stop,
    Print,
    ClearData,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceBrowserUserAgent {
    #[default]
    Desktop,
    Mobile,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpaceBrowserUpdate {
    pub tab_id: String,
    pub url: Option<String>,
    pub title: Option<String>,
    pub loading: Option<bool>,
    pub can_go_back: Option<bool>,
    pub can_go_forward: Option<bool>,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpaceBrowserDownload {
    pub tab_id: String,
    pub file_name: String,
    pub path: Option<String>,
    pub success: bool,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpaceBrowserOpenTab {
    pub source_tab_id: String,
    pub url: String,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct SpaceBrowserBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct OpenSpaceBrowserRequest {
    pub tab_id: String,
    pub url: String,
    pub bounds: SpaceBrowserBounds,
    #[serde(default)]
    pub user_agent: SpaceBrowserUserAgent,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct SyncSpaceBrowserRequest {
    pub tab_id: String,
    pub bounds: SpaceBrowserBounds,
    pub visible: bool,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct NavigateSpaceBrowserRequest {
    pub tab_id: String,
    pub action: SpaceBrowserAction,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct SetSpaceBrowserZoomRequest {
    pub tab_id: String,
    pub zoom: f64,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct FindInSpaceBrowserRequest {
    pub tab_id: String,
    pub query: String,
    pub forward: bool,
}
