use serde::{Deserialize, Serialize};
use ts_rs::TS;
use url::Url;

use super::super::contracts::GatewayAccessLevel;

pub(in crate::local_gateway) fn build_redirect_url(
    redirect_uri: &str,
    params: &[(&str, &str)],
    state: Option<&str>,
) -> Result<String, &'static str> {
    let mut url = Url::parse(redirect_uri).map_err(|_| "oauth-redirect-uri-invalid")?;
    {
        let mut query = url.query_pairs_mut();
        for (key, value) in params {
            query.append_pair(key, value);
        }
        if let Some(state_value) = state {
            query.append_pair("state", state_value);
        }
    }
    Ok(url.into())
}

pub(in crate::local_gateway) const SCOPE_READ: &str = "knovum:read";
pub(in crate::local_gateway) const SCOPE_CAPTURE: &str = "knovum:capture";
pub(in crate::local_gateway) const SCOPE_WRITE: &str = "knovum:write";
pub(in crate::local_gateway) const SUPPORTED_SCOPES: [&str; 3] =
    [SCOPE_READ, SCOPE_CAPTURE, SCOPE_WRITE];

pub(in crate::local_gateway) fn access_level_to_scope(level: GatewayAccessLevel) -> &'static str {
    match level {
        GatewayAccessLevel::ReadOnly => SCOPE_READ,
        GatewayAccessLevel::Capture => SCOPE_CAPTURE,
        GatewayAccessLevel::ReadWrite => SCOPE_WRITE,
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct PendingOAuthAuthorization {
    pub request_id: String,
    pub client_name: String,
    pub redirect_uri: String,
    pub suggested_access_level: GatewayAccessLevel,
    pub existing_client_id: Option<String>,
    pub existing_client_name: Option<String>,
    pub existing_allowed_space_ids: Option<Vec<String>>,
    pub expires_at: i64,
    pub pending_count: u32,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub enum OAuthAuthorizationDecision {
    #[serde(rename_all = "camelCase")]
    Approve {
        name: String,
        access_level: GatewayAccessLevel,
        allowed_space_ids: Option<Vec<String>>,
    },
    Deny,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "settings/")]
pub struct DecideOAuthAuthorizationRequest {
    pub request_id: String,
    pub decision: OAuthAuthorizationDecision,
}

#[derive(Clone, Debug)]
pub(in crate::local_gateway) struct EnqueueAuthorizationInput {
    pub(in crate::local_gateway) oauth_client_id: String,
    pub(in crate::local_gateway) client_name: String,
    pub(in crate::local_gateway) redirect_uri: String,
    pub(in crate::local_gateway) state: Option<String>,
    pub(in crate::local_gateway) code_challenge: String,
    pub(in crate::local_gateway) resource: Option<String>,
    pub(in crate::local_gateway) suggested_access_level: GatewayAccessLevel,
    pub(in crate::local_gateway) existing_client_id: Option<String>,
    pub(in crate::local_gateway) existing_client_name: Option<String>,
    pub(in crate::local_gateway) existing_allowed_space_ids: Option<Vec<String>>,
}

#[derive(Clone, Debug)]
pub(in crate::local_gateway) struct EnqueuedAuthorization {
    pub(in crate::local_gateway) request_id: String,
    pub(in crate::local_gateway) wait_token: String,
}

#[derive(Clone, Debug)]
pub(in crate::local_gateway) struct ApprovedGrant {
    pub(in crate::local_gateway) name: String,
    pub(in crate::local_gateway) access_level: GatewayAccessLevel,
    pub(in crate::local_gateway) allowed_space_ids: Option<Vec<String>>,
}

#[derive(Clone, Debug)]
pub(in crate::local_gateway) struct OAuthDecisionOutcome {
    pub(in crate::local_gateway) client_id: Option<String>,
    pub(in crate::local_gateway) client_name: String,
    pub(in crate::local_gateway) next_pending: Option<PendingOAuthAuthorization>,
}

#[derive(Clone, Debug)]
pub(in crate::local_gateway) struct ConsumedAuthCode {
    pub(in crate::local_gateway) oauth_client_id: String,
    pub(in crate::local_gateway) redirect_uri: String,
    pub(in crate::local_gateway) code_challenge: String,
    pub(in crate::local_gateway) resource: Option<String>,
    pub(in crate::local_gateway) approved_name: String,
    pub(in crate::local_gateway) approved_access_level: GatewayAccessLevel,
    pub(in crate::local_gateway) approved_allowed_space_ids: Option<Vec<String>>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::local_gateway) enum WaitOutcome {
    Pending,
    Complete { redirect_url: String },
    Expired,
}
