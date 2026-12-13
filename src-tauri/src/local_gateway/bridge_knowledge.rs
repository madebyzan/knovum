use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Path, State},
    http::{Request, StatusCode},
    response::Response,
};
use serde_json::json;

use super::{
    audit::{self, AuditEvent},
    bridge_http::{
        authenticate_bridge_token, error_response, extract_bridge_auth, json_response,
        map_domain_error, parse_json_body, require_app_handle,
    },
    contracts::{GatewayAuditOperation, GatewayAuditOutcome, GatewayClient, GatewayClientSurface},
    server::GatewayHttpState,
};
use crate::spaces::{
    ingestion::{contracts::KnowledgeMatchRequest, knowledge_match::match_knowledge},
    queries::knowledge_projection,
};

pub(super) async fn search_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client) = match authenticate_bridge_token(&state, auth).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let payload: KnowledgeMatchRequest = match parse_json_body(request, 256 * 1024).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
    };
    let app = match require_app_handle(&state, cors.as_deref()) {
        Ok(app) => app,
        Err(response) => return *response,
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
            record_bridge_audit(
                &state,
                &client,
                GatewayAuditOperation::KnowledgeMatch,
                None,
                GatewayAuditOutcome::Ok,
                Some(&summary),
            )
            .await;
            json_response(StatusCode::OK, json!(response), cors.as_deref())
        }
        Err(error) => {
            let (status, code, public_message) = map_domain_error(&error);
            record_bridge_audit(
                &state,
                &client,
                GatewayAuditOperation::KnowledgeMatch,
                None,
                GatewayAuditOutcome::Error,
                Some(&error.message),
            )
            .await;
            error_response(status, code, &public_message, cors.as_deref())
        }
    }
}

pub(super) async fn spaces_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client) = match authenticate_bridge_token(&state, auth).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let app = match require_app_handle(&state, cors.as_deref()) {
        Ok(app) => app,
        Err(response) => return *response,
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

pub(super) async fn space_structure_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(space_id): Path<String>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client) = match authenticate_bridge_token(&state, auth).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let trimmed_space = space_id.trim();
    if let Some(allowed) = client.allowed_space_set() {
        if !allowed.contains(trimmed_space) {
            record_bridge_audit(
                &state,
                &client,
                GatewayAuditOperation::KnowledgeMatch,
                Some(trimmed_space),
                GatewayAuditOutcome::Denied,
                Some("space outside client allowlist"),
            )
            .await;
            return error_response(
                StatusCode::FORBIDDEN,
                "bridge-space-forbidden",
                "Client is not authorized to read this Space",
                cors.as_deref(),
            );
        }
    }
    let app = match require_app_handle(&state, cors.as_deref()) {
        Ok(app) => app,
        Err(response) => return *response,
    };
    let Ok(pool) = crate::spaces::db::pool(app).await else {
        return error_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "bridge-runtime-unavailable",
            "Space database unavailable",
            cors.as_deref(),
        );
    };
    let Ok(mut conn) = pool.acquire().await else {
        return error_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "space-structure-failed",
            "Unable to inspect Space structure",
            cors.as_deref(),
        );
    };
    match knowledge_projection::load_structure_overview(&mut conn, trimmed_space).await {
        Ok(overview) => json_response(StatusCode::OK, json!(overview), cors.as_deref()),
        Err(error) if error.starts_with("space-unavailable:") => error_response(
            StatusCode::NOT_FOUND,
            "space-unavailable",
            "Space not found or archived",
            cors.as_deref(),
        ),
        Err(error) => {
            log::warn!("local_gateway space_structure failed: {error}");
            error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "space-structure-failed",
                "Unable to inspect Space structure",
                cors.as_deref(),
            )
        }
    }
}

pub(super) async fn record_bridge_audit(
    state: &GatewayHttpState,
    client: &GatewayClient,
    operation: GatewayAuditOperation,
    space_id: Option<&str>,
    outcome: GatewayAuditOutcome,
    summary: Option<&str>,
) {
    audit::record_audit(
        &state.pool,
        state.app.as_ref(),
        AuditEvent {
            client_id: Some(&client.id),
            client_name: &client.name,
            surface: GatewayClientSurface::LocalBridge,
            operation,
            space_id,
            outcome,
            summary,
        },
    )
    .await;
}
