use std::sync::{Arc, RwLock};

use sqlx::SqlitePool;
use tauri::{AppHandle, Emitter};

use super::{
    companion_approval::CompanionApprovalStore,
    contracts::{LocalGatewayChangeEvent, LocalGatewayChangeKind},
    mcp_pool::McpServicePool,
    oauth::flow::OAuthFlowStore,
    pairing::PairingStore,
};
use crate::foundation::local_http::RateLimiter;

pub(super) struct GatewayHttpState {
    pub(super) app: Option<AppHandle>,
    pub(super) pool: SqlitePool,
    pub(super) pairing: PairingStore,
    pub(super) companion_approval: CompanionApprovalStore,
    pub(super) oauth_flow: OAuthFlowStore,
    pub(super) expected_host: String,
    pub(super) allowed_extension_ids: Arc<RwLock<Vec<String>>>,
    pub(super) version: String,
    pub(super) mcp_pool: McpServicePool,
    pub(super) mcp_limiter: RateLimiter,
    pub(super) bridge_limiter: RateLimiter,
    pub(super) pair_limiter: RateLimiter,
    pub(super) auth_fail_limiter: RateLimiter,
    pub(super) oauth_register_limiter: RateLimiter,
    pub(super) oauth_token_limiter: RateLimiter,
}

pub(super) fn emit_gateway_change(
    app: Option<&AppHandle>,
    kind: LocalGatewayChangeKind,
    client_name: Option<String>,
) {
    let Some(app_handle) = app else {
        return;
    };
    let _ = app_handle.emit(
        crate::foundation::tauri_events::LOCAL_GATEWAY_CHANGED,
        LocalGatewayChangeEvent { kind, client_name },
    );
}
