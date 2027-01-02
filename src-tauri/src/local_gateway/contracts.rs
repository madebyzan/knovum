use std::collections::BTreeSet;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::spaces::agent_mcp_server::session_mode::{ExternalMcpAccessLevel, ExternalMcpPolicy};

pub(crate) const DEFAULT_GATEWAY_PORT: u16 = 47_821;
pub(crate) const MIN_GATEWAY_PORT: u16 = 1_024;
pub(crate) const MAX_GATEWAY_PORT: u16 = 65_535;
pub(crate) const MAX_EXTENSION_IDS: usize = 32;
pub(crate) const MAX_EXTENSION_ID_LENGTH: usize = 128;
pub(crate) const MAX_CLIENT_NAME_LENGTH: usize = 80;
pub(crate) const BRIDGE_API_PREFIX: &str = "/api/v1";

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "settings/")]
pub enum GatewayClientSurface {
    LocalBridge,
    ExternalMcp,
}

impl GatewayClientSurface {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::LocalBridge => "local_bridge",
            Self::ExternalMcp => "external_mcp",
        }
    }

    pub(crate) fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "local_bridge" => Ok(Self::LocalBridge),
            "external_mcp" => Ok(Self::ExternalMcp),
            _ => Err("gateway-client-surface-invalid".into()),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "settings/")]
pub enum GatewayAccessLevel {
    ReadOnly,
    Capture,
    ReadWrite,
}

impl GatewayAccessLevel {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::ReadOnly => "read_only",
            Self::Capture => "capture",
            Self::ReadWrite => "read_write",
        }
    }

    pub(crate) fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "read_only" => Ok(Self::ReadOnly),
            "capture" => Ok(Self::Capture),
            "read_write" => Ok(Self::ReadWrite),
            _ => Err("gateway-access-level-invalid".into()),
        }
    }

    pub(crate) fn to_mcp_level(self) -> ExternalMcpAccessLevel {
        match self {
            Self::ReadOnly => ExternalMcpAccessLevel::ReadOnly,
            Self::Capture => ExternalMcpAccessLevel::Capture,
            Self::ReadWrite => ExternalMcpAccessLevel::ReadWrite,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "settings/")]
pub enum GatewayClientAuthMethod {
    StaticToken,
    #[serde(rename = "oauth")]
    OAuth,
}

impl GatewayClientAuthMethod {
    pub(crate) fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "static_token" => Ok(Self::StaticToken),
            "oauth" => Ok(Self::OAuth),
            _ => Err("gateway-client-auth-method-invalid".into()),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "settings/")]
pub enum GatewayAuditOperation {
    PairExchange,
    Capture,
    KnowledgeMatch,
    BridgeAuth,
    McpAuth,
    McpRpc,
    #[serde(rename = "oauth_authorize")]
    OAuthAuthorize,
    #[serde(rename = "oauth_token")]
    OAuthToken,
    PublishDispatch,
}

impl GatewayAuditOperation {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::PairExchange => "pair_exchange",
            Self::Capture => "capture",
            Self::KnowledgeMatch => "knowledge_match",
            Self::BridgeAuth => "bridge_auth",
            Self::McpAuth => "mcp_auth",
            Self::McpRpc => "mcp_rpc",
            Self::OAuthAuthorize => "oauth_authorize",
            Self::OAuthToken => "oauth_token",
            Self::PublishDispatch => "publish_dispatch",
        }
    }

    pub(crate) fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "pair_exchange" => Ok(Self::PairExchange),
            "capture" => Ok(Self::Capture),
            "knowledge_match" => Ok(Self::KnowledgeMatch),
            "bridge_auth" => Ok(Self::BridgeAuth),
            "mcp_auth" => Ok(Self::McpAuth),
            "mcp_rpc" => Ok(Self::McpRpc),
            "oauth_authorize" => Ok(Self::OAuthAuthorize),
            "oauth_token" => Ok(Self::OAuthToken),
            "publish_dispatch" => Ok(Self::PublishDispatch),
            _ => Err("gateway-audit-operation-invalid".into()),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "settings/")]
pub enum GatewayAuditOutcome {
    Ok,
    Deduplicated,
    Denied,
    Error,
}

impl GatewayAuditOutcome {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Ok => "ok",
            Self::Deduplicated => "deduplicated",
            Self::Denied => "denied",
            Self::Error => "error",
        }
    }

    pub(crate) fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "ok" => Ok(Self::Ok),
            "deduplicated" => Ok(Self::Deduplicated),
            "denied" => Ok(Self::Denied),
            "error" => Ok(Self::Error),
            _ => Err("gateway-audit-outcome-invalid".into()),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "settings/")]
pub enum LocalGatewayChangeKind {
    Pairing,
    Audit,
    Clients,
    #[serde(rename = "oauth_pending")]
    OAuthPending,
    CompanionApprovalPending,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct LocalGatewayStatus {
    pub enabled: bool,
    pub running: bool,
    pub port: u16,
    pub bound_port: Option<u16>,
    pub bridge_url: Option<String>,
    pub mcp_url: Option<String>,
    pub allowed_extension_ids: Vec<String>,
    pub last_error: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct CompanionExtensionStatus {
    pub version: String,
    pub install_dir: Option<String>,
    pub ready: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct PendingCompanionApproval {
    pub request_id: String,
    pub client_name: String,
    pub extension_id: String,
    pub suggested_access_level: GatewayAccessLevel,
    pub expires_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub enum CompanionApprovalDecision {
    #[serde(rename_all = "camelCase")]
    Approve {
        name: String,
        access_level: GatewayAccessLevel,
        #[serde(default)]
        allowed_space_ids: Option<Vec<String>>,
    },
    Deny,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct DecideCompanionApprovalRequest {
    pub request_id: String,
    pub decision: CompanionApprovalDecision,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct UpdateGatewaySettingsRequest {
    pub enabled: bool,
    pub port: u16,
    pub allowed_extension_ids: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct GatewayClient {
    pub id: String,
    pub name: String,
    pub surface: GatewayClientSurface,
    pub auth_method: GatewayClientAuthMethod,
    pub access_level: GatewayAccessLevel,
    /// `None` authorizes all non-archived Spaces; `Some` restricts access to listed Space IDs.
    pub allowed_space_ids: Option<Vec<String>>,
    pub token_prefix: String,
    pub enabled: bool,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_used_at: Option<i64>,
}

impl GatewayClient {
    pub(crate) fn allowed_space_set(&self) -> Option<BTreeSet<String>> {
        self.allowed_space_ids
            .as_ref()
            .map(|ids| ids.iter().cloned().collect())
    }

    pub(crate) fn to_mcp_policy(&self) -> ExternalMcpPolicy {
        ExternalMcpPolicy {
            client_id: self.id.clone(),
            client_name: self.name.clone(),
            access_level: self.access_level.to_mcp_level(),
            allowed_space_ids: self.allowed_space_set(),
        }
    }

    pub(crate) fn allows_capture(&self) -> bool {
        matches!(
            self.access_level,
            GatewayAccessLevel::Capture | GatewayAccessLevel::ReadWrite
        )
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct CreateGatewayClientRequest {
    pub name: String,
    pub surface: GatewayClientSurface,
    pub access_level: GatewayAccessLevel,
    #[serde(default)]
    pub allowed_space_ids: Option<Vec<String>>,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct UpdateGatewayClientRequest {
    pub client_id: String,
    pub name: String,
    pub access_level: GatewayAccessLevel,
    #[serde(default)]
    pub allowed_space_ids: Option<Vec<String>>,
    pub enabled: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct IssuedGatewayClient {
    pub client: GatewayClient,
    /// Returned exactly once at creation or token rotation; never retrievable again.
    pub token: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct CreatePairingChallengeRequest {
    pub label: String,
    pub access_level: GatewayAccessLevel,
    #[serde(default)]
    pub allowed_space_ids: Option<Vec<String>>,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct PairingChallenge {
    pub code: String,
    pub label: String,
    pub access_level: GatewayAccessLevel,
    pub allowed_space_ids: Option<Vec<String>>,
    pub expires_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct GatewayAuditEvent {
    pub id: String,
    pub client_id: Option<String>,
    pub client_name: String,
    pub surface: GatewayClientSurface,
    pub operation: GatewayAuditOperation,
    pub space_id: Option<String>,
    pub outcome: GatewayAuditOutcome,
    pub summary: Option<String>,
    pub created_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct LocalGatewayChangeEvent {
    pub kind: LocalGatewayChangeKind,
    pub client_name: Option<String>,
}
