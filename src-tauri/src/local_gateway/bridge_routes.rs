use std::sync::Arc;

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    response::Response,
    routing::{get, options, post},
    Router,
};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::{
    audit::{self, AuditEvent},
    bridge_http::{
        authenticate_bridge_token, error_response, extract_bridge_auth, json_response,
        parse_json_body, rate_limited_response, verify_bridge_envelope,
    },
    bridge_knowledge::{captures_handler, matches_handler},
    contracts::{
        CreateGatewayClientRequest, GatewayAccessLevel, GatewayAuditOperation, GatewayAuditOutcome,
        GatewayClientSurface, LocalGatewayChangeKind,
    },
    credentials,
    server::{emit_gateway_change, GatewayHttpState},
};
use crate::{foundation::local_http::preflight_response, spaces::queries::knowledge_projection};

const BRIDGE_PROTOCOL_VERSION: u32 = 1;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PairExchangeRequest {
    code: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BridgeClientSummary<'a> {
    id: &'a str,
    name: &'a str,
    access_level: GatewayAccessLevel,
    allowed_space_ids: &'a Option<Vec<String>>,
}

pub(super) fn router() -> Router<Arc<GatewayHttpState>> {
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
            "/api/v1/status",
            get(status_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/spaces",
            get(spaces_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/captures",
            post(captures_handler).options(preflight_handler),
        )
        .route(
            "/api/v1/matches",
            post(matches_handler).options(preflight_handler),
        )
        .route("/api/v1/{*path}", options(preflight_handler))
}

async fn preflight_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    match verify_bridge_envelope(&state, &request) {
        Ok(cors_origin) => preflight_response(cors_origin.as_deref()),
        Err(status) => error_response(
            status,
            "bridge-origin-rejected",
            "Origin or Host rejected",
            None,
        ),
    }
}

async fn health_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let cors = match verify_bridge_envelope(&state, &request) {
        Ok(cors) => cors,
        Err(status) => {
            return error_response(
                status,
                "bridge-origin-rejected",
                "Origin or Host rejected",
                None,
            );
        }
    };
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "product": "Knovum",
            "version": state.version,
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
        Err(status) => {
            return error_response(
                status,
                "bridge-origin-rejected",
                "Origin or Host rejected",
                None,
            );
        }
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
    let (cors, token) = match extract_bridge_auth(&state, &request) {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let (cors, client) = match authenticate_bridge_token(&state, cors, &token).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let summary = BridgeClientSummary {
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

async fn spaces_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let (cors, token) = match extract_bridge_auth(&state, &request) {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let (cors, client) = match authenticate_bridge_token(&state, cors, &token).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let Some(app) = state.app.as_ref() else {
        return error_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "bridge-runtime-unavailable",
            "Desktop app runtime unavailable",
            cors.as_deref(),
        );
    };
    let allowed = client.allowed_space_set();
    match knowledge_projection::list_allowed_spaces(app, allowed.as_ref()).await {
        Ok(spaces) => json_response(StatusCode::OK, json!({ "spaces": spaces }), cors.as_deref()),
        Err(error) => {
            log::warn!("local_gateway list_allowed_spaces failed: {error}");
            error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "spaces-list-failed",
                "Unable to list authorized Spaces",
                cors.as_deref(),
            )
        }
    }
}
