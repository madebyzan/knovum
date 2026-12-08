use std::sync::Arc;

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    response::Response,
};
use serde_json::json;

use super::{
    audit::{self, AuditEvent},
    bridge_http::{
        authenticate_bridge_token, error_response, extract_bridge_auth, extract_idempotency_key,
        json_response, map_domain_error, parse_json_body,
    },
    contracts::{GatewayAuditOperation, GatewayAuditOutcome, GatewayClientSurface},
    server::GatewayHttpState,
};
use crate::{
    foundation::local_http::DEFAULT_MAX_BODY_BYTES,
    spaces::ingestion::{
        capture::capture_into_space,
        contracts::{CaptureRequest, KnowledgeMatchRequest},
        knowledge_match::match_knowledge,
    },
};

pub(super) async fn captures_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let (cors, token) = match extract_bridge_auth(&state, &request) {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let header_key = extract_idempotency_key(request.headers());
    let (cors, client) = match authenticate_bridge_token(&state, cors, &token).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    if !client.allows_capture() {
        audit::record_audit(
            &state.pool,
            state.app.as_ref(),
            AuditEvent {
                client_id: Some(&client.id),
                client_name: &client.name,
                surface: GatewayClientSurface::LocalBridge,
                operation: GatewayAuditOperation::Capture,
                space_id: None,
                outcome: GatewayAuditOutcome::Denied,
                summary: Some("client access level is read_only"),
            },
        )
        .await;
        return error_response(
            StatusCode::FORBIDDEN,
            "bridge-capture-forbidden",
            "Client access level does not allow capture",
            cors.as_deref(),
        );
    }
    let mut payload: CaptureRequest = match parse_json_body(request, DEFAULT_MAX_BODY_BYTES).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
    };
    if payload.idempotency_key.is_none() {
        payload.idempotency_key = header_key;
    }
    let Some(app) = state.app.as_ref() else {
        return error_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "bridge-runtime-unavailable",
            "Desktop app runtime unavailable",
            cors.as_deref(),
        );
    };
    let actor_id = format!("local_bridge:{}", client.id);
    let allowed = client.allowed_space_set();
    match capture_into_space(app, &actor_id, allowed.as_ref(), payload).await {
        Ok(outcome) => {
            audit::record_audit(
                &state.pool,
                state.app.as_ref(),
                AuditEvent {
                    client_id: Some(&client.id),
                    client_name: &client.name,
                    surface: GatewayClientSurface::LocalBridge,
                    operation: GatewayAuditOperation::Capture,
                    space_id: Some(&outcome.space_id),
                    outcome: if outcome.already_exists {
                        GatewayAuditOutcome::Deduplicated
                    } else {
                        GatewayAuditOutcome::Ok
                    },
                    summary: Some(&outcome.title),
                },
            )
            .await;
            let status = if outcome.already_exists {
                StatusCode::OK
            } else {
                StatusCode::CREATED
            };
            json_response(status, json!(outcome), cors.as_deref())
        }
        Err(error) => {
            let (status, code, public_message) = map_domain_error(&error);
            audit::record_audit(
                &state.pool,
                state.app.as_ref(),
                AuditEvent {
                    client_id: Some(&client.id),
                    client_name: &client.name,
                    surface: GatewayClientSurface::LocalBridge,
                    operation: GatewayAuditOperation::Capture,
                    space_id: None,
                    outcome: GatewayAuditOutcome::Error,
                    summary: Some(&error.message),
                },
            )
            .await;
            error_response(status, code, &public_message, cors.as_deref())
        }
    }
}

pub(super) async fn matches_handler(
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
    let payload: KnowledgeMatchRequest = match parse_json_body(request, 256 * 1024).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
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
    match match_knowledge(app, allowed.as_ref(), payload).await {
        Ok(response) => {
            let summary = format!(
                "duplicates={}, related={}, objects={}",
                response.duplicates.len(),
                response.related.len(),
                response.objects.len()
            );
            audit::record_audit(
                &state.pool,
                state.app.as_ref(),
                AuditEvent {
                    client_id: Some(&client.id),
                    client_name: &client.name,
                    surface: GatewayClientSurface::LocalBridge,
                    operation: GatewayAuditOperation::KnowledgeMatch,
                    space_id: None,
                    outcome: GatewayAuditOutcome::Ok,
                    summary: Some(&summary),
                },
            )
            .await;
            json_response(StatusCode::OK, json!(response), cors.as_deref())
        }
        Err(error) => {
            let (status, code, public_message) = map_domain_error(&error);
            error_response(status, code, &public_message, cors.as_deref())
        }
    }
}
