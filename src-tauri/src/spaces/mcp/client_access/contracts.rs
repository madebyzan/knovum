use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "../../../features/settings/contracts/generated/")]
pub struct McpClientAccess {
    pub enabled: bool,
    pub port: u16,
    pub endpoint: String,
    pub listening: bool,
    pub listen_error: Option<String>,
    pub clients: Vec<McpConnectedClient>,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "../../../features/settings/contracts/generated/")]
pub struct McpConnectedClient {
    pub authorization_id: String,
    pub client_name: String,
    pub space_id: String,
    pub space_title: Option<String>,
    pub can_write: bool,
    pub created_at: i64,
    pub last_used_at: i64,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "../../../features/settings/contracts/generated/")]
pub struct McpClientConsent {
    pub id: String,
    pub client_name: String,
    pub redirect_host: String,
    pub write_requested: bool,
    pub spaces: Vec<McpConsentSpace>,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "../../../features/settings/contracts/generated/")]
pub struct McpConsentSpace {
    pub id: String,
    pub title: String,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
#[ts(export_to = "../../../features/settings/contracts/generated/")]
pub enum McpClientConsentDecision {
    Approve {
        #[serde(rename = "spaceId")]
        space_id: String,
        write: bool,
    },
    Deny,
}
