use serde::Serialize;
use ts_rs::TS;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct WikiLinkBacklink {
    pub source_node_id: String,
    pub source_title: String,
    pub source_kind: String,
    pub context_snippet: String,
    pub alias: Option<String>,
    pub occurrence_index: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct WikiLinkOutgoing {
    pub target_node_id: Option<String>,
    pub target_title: String,
    pub target_kind: Option<String>,
    pub alias: Option<String>,
    pub resolved: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct NodeWikiLinksProjection {
    pub backlinks: Vec<WikiLinkBacklink>,
    pub outgoing: Vec<WikiLinkOutgoing>,
    pub unresolved_mentions: Vec<WikiLinkBacklink>,
}
