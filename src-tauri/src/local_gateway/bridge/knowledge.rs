use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Path, State},
    http::{Request, StatusCode},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::json;
use tauri::Emitter;

use super::super::{
    contracts::{GatewayAuditOperation, GatewayAuditOutcome},
    http_state::GatewayHttpState,
};
use super::http::{
    authenticate_bridge_token, error_response, extract_bridge_auth, json_response,
    map_domain_error, parse_json_body, record_bridge_audit, require_allowed_space,
    require_app_handle,
};
use crate::{
    foundation::{
        desktop_notifications::DesktopNotificationTarget,
        main_window::{main_window, MAIN_WINDOW_LABEL},
        tauri_events::NOTIFICATION_NAVIGATE,
    },
    spaces::{
        ingestion::{contracts::KnowledgeMatchRequest, knowledge_match::match_knowledge},
        queries::knowledge_projection,
    },
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct OpenTargetRequest {
    space_id: String,
    #[serde(default)]
    node_id: Option<String>,
}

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
    if let Err(rejected) = require_allowed_space(
        &state,
        &client,
        GatewayAuditOperation::KnowledgeMatch,
        trimmed_space,
        cors.as_deref(),
    )
    .await
    {
        return rejected.into_response();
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

pub(super) async fn open_target_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client) = match authenticate_bridge_token(&state, auth).await {
        Ok(pair) => pair,
        Err(response) => return *response,
    };
    let payload: OpenTargetRequest = match parse_json_body(request, 16 * 1024).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
    };
    let space_id = payload.space_id.trim().to_owned();
    if space_id.is_empty() {
        return error_response(
            StatusCode::BAD_REQUEST,
            "bridge-invalid-space",
            "spaceId is required",
            cors.as_deref(),
        );
    }
    if let Err(rejected) = require_allowed_space(
        &state,
        &client,
        GatewayAuditOperation::KnowledgeMatch,
        &space_id,
        cors.as_deref(),
    )
    .await
    {
        return rejected.into_response();
    }
    let app = match require_app_handle(&state, cors.as_deref()) {
        Ok(app) => app,
        Err(response) => return *response,
    };
    let node_id = payload
        .node_id
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());

    let Some(window) = main_window(app) else {
        return error_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "bridge-window-unavailable",
            "Main desktop window is unavailable",
            cors.as_deref(),
        );
    };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    let target = DesktopNotificationTarget {
        space_id: Some(space_id),
        node_id,
        ..DesktopNotificationTarget::default()
    };
    if let Err(error) = app.emit_to(MAIN_WINDOW_LABEL, NOTIFICATION_NAVIGATE, target) {
        log::warn!("local_gateway open_target emit failed: {error}");
        return error_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "bridge-navigate-failed",
            "Unable to deliver navigation event to main window",
            cors.as_deref(),
        );
    }
    json_response(StatusCode::OK, json!({ "ok": true }), cors.as_deref())
}
