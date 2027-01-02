use std::sync::Arc;

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    response::Response,
    routing::{get, post},
    Router,
};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::super::{
    audit::{self, AuditEvent},
    contracts::{
        CreateGatewayClientRequest, GatewayAccessLevel, GatewayAuditOperation, GatewayAuditOutcome,
        GatewayClientSurface, LocalGatewayChangeKind,
    },
    credentials,
    http_state::{emit_gateway_change, GatewayHttpState},
};
use super::{
    capture::captures_handler,
    companion_pair::pair_request_handler,
    http::{
        authenticate_bridge_token, error_response, extract_bridge_auth, json_response,
        origin_rejected_response, parse_json_body, rate_limited_response, verify_bridge_envelope,
    },
    knowledge::{open_target_handler, search_handler, space_structure_handler, spaces_handler},
    publish,
};
use crate::foundation::local_http::preflight_response;

const BRIDGE_PROTOCOL_VERSION: u32 = 1;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PairExchangeRequest {
    code: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BridgeClientSnapshot<'a> {
    id: &'a str,
    name: &'a str,
    access_level: GatewayAccessLevel,
    allowed_space_ids: &'a Option<Vec<String>>,
}

pub(in crate::local_gateway) fn router() -> Router<Arc<GatewayHttpState>> {
    Router::new()
        .route(
            "/api/v1/health",
            get(health_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/pair",
            post(pair_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/pair/request",
            post(pair_request_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/status",
            get(status_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/spaces",
            get(spaces_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/spaces/{space_id}/structure",
            get(space_structure_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/captures",
            post(captures_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/search",
            post(search_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/open",
            post(open_target_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/heartbeat",
            post(publish::dispatch::heartbeat_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/records",
            get(publish::records::list_records_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/metrics/sync",
            post(publish::records::trigger_metrics_sync_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/pending",
            get(publish::dispatch::pending_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/jobs/{job_id}",
            get(publish::dispatch::job_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/jobs/{job_id}/assets/{asset_id}",
            get(publish::dispatch::job_asset_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/jobs/{job_id}/report",
            post(publish::dispatch::report_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/jobs/{job_id}/clipboard",
            post(publish::dispatch::clipboard_stage_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/jobs/{job_id}/clipboard/restore",
            post(publish::dispatch::clipboard_restore_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/publish/metrics/{sync_id}/report",
            post(publish::dispatch::metrics_report_handler).options(preflight_handler),
        )
}

async fn preflight_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    match verify_bridge_envelope(&state, &request) {
        Ok(cors_origin) => preflight_response(cors_origin.as_deref()),
        Err(status) => origin_rejected_response(status),
    }
}

async fn health_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let cors = match verify_bridge_envelope(&state, &request) {
        Ok(cors) => cors,
        Err(status) => return origin_rejected_response(status),
    };
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "product": "Knovum",
            "version": state.version,
            "companionExtensionVersion": state.version,
            "protocolVersion": BRIDGE_PROTOCOL_VERSION,
        }),
        cors.as_deref(),
    )
}

async fn pair_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let cors = match verify_bridge_envelope(&state, &request) {
        Ok(cors) => cors,
        Err(status) => return origin_rejected_response(status),
    };
    if let Err(retry_after) = state.pair_limiter.check("pair") {
        return rate_limited_response(
            "pairing-rate-limited",
            "Too many pairing attempts; try again shortly",
            retry_after,
            cors.as_deref(),
        );
    }
    let payload: PairExchangeRequest = match parse_json_body(request, 8 * 1024).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
    };
    let Ok(now) = crate::foundation::clock::unix_time_millis() else {
        return error_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "clock-unavailable",
            "System clock unavailable",
            cors.as_deref(),
        );
    };
    let challenge = match state.pairing.consume(&payload.code, now) {
        Ok(challenge) => challenge,
        Err(reason) => {
            if reason == "pairing-challenge-locked" || reason == "pairing-challenge-expired" {
                emit_gateway_change(state.app.as_ref(), LocalGatewayChangeKind::Pairing, None);
            }
            audit::record_audit(
                &state.pool,
                state.app.as_ref(),
                AuditEvent {
                    client_id: None,
                    client_name: "pairing",
                    surface: GatewayClientSurface::LocalBridge,
                    operation: GatewayAuditOperation::PairExchange,
                    space_id: None,
                    outcome: GatewayAuditOutcome::Denied,
                    summary: Some(&reason),
                },
            )
            .await;
            return error_response(
                StatusCode::UNAUTHORIZED,
                &reason,
                "Pairing failed",
                cors.as_deref(),
            );
        }
    };
    let issued = match credentials::create_client(
        &state.pool,
        CreateGatewayClientRequest {
            name: challenge.label,
            surface: GatewayClientSurface::LocalBridge,
            access_level: challenge.access_level,
            allowed_space_ids: challenge.allowed_space_ids,
        },
    )
    .await
    {
        Ok(issued) => issued,
        Err(error) => {
            log::warn!("local_gateway pairing client creation failed: {error}");
            return error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "pairing-issue-failed",
                "Failed to issue client credentials",
                cors.as_deref(),
            );
        }
    };
    emit_gateway_change(
        state.app.as_ref(),
        LocalGatewayChangeKind::Pairing,
        Some(issued.client.name.clone()),
    );
    audit::record_audit(
        &state.pool,
        state.app.as_ref(),
        AuditEvent {
            client_id: Some(&issued.client.id),
            client_name: &issued.client.name,
            surface: GatewayClientSurface::LocalBridge,
            operation: GatewayAuditOperation::PairExchange,
            space_id: None,
            outcome: GatewayAuditOutcome::Ok,
            summary: None,
        },
    )
    .await;
    json_response(StatusCode::CREATED, json!(issued), cors.as_deref())
}

async fn status_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client) = match authenticate_bridge_token(&state, auth).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let summary = BridgeClientSnapshot {
        id: &client.id,
        name: &client.name,
        access_level: client.access_level,
        allowed_space_ids: &client.allowed_space_ids,
    };
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "version": state.version,
            "protocolVersion": BRIDGE_PROTOCOL_VERSION,
            "client": summary,
        }),
        cors.as_deref(),
    )
}
