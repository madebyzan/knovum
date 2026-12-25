use std::{fs, sync::Arc};

use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderValue, Request, StatusCode},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::json;
use tauri::AppHandle;

use super::super::{
    audit::{self, AuditEvent},
    contracts::{GatewayAuditOperation, GatewayAuditOutcome, GatewayClient, GatewayClientSurface},
    server::GatewayHttpState,
};
use super::http::{
    authenticate_bridge_token, error_response, extract_bridge_auth, json_response, parse_json_body,
    require_app_handle,
};
use crate::{
    foundation::local_http::apply_cors_headers,
    spaces::publishing::{
        clipboard_bridge,
        contracts::PublishDeliveryChannel,
        dispatch_queue::{apply_job_report, hub, PublishJobReport},
        metrics_sync::{apply_metrics_sync_report, MetricsSyncReport},
    },
};

const MAX_REPORT_BODY_BYTES: usize = 6 * 1024 * 1024;
const MAX_CLIPBOARD_BODY_BYTES: usize = 2 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct PendingQuery {
    #[serde(default)]
    wait_ms: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct HeartbeatPayload {
    #[serde(default)]
    extension_version: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ClipboardStagePayload {
    #[serde(default)]
    html: Option<String>,
    plain_text: String,
}

async fn authenticate_publish_request(
    state: &GatewayHttpState,
    auth: Result<(Option<String>, String), Box<Response>>,
) -> Result<(Option<String>, GatewayClient, &AppHandle), Box<Response>> {
    let (cors, client) = authenticate_bridge_token(state, auth).await?;
    let app = require_app_handle(state, cors.as_deref())?;
    Ok((cors, client, app))
}

pub(super) async fn heartbeat_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client, app) = match authenticate_publish_request(&state, auth).await {
        Ok(ctx) => ctx,
        Err(response) => return *response,
    };
    let payload: HeartbeatPayload = match parse_json_body(request, 4 * 1024).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
    };
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    hub(app).record_heartbeat(&client.name, payload.extension_version.as_deref(), now);
    json_response(
        StatusCode::OK,
        json!({ "ok": true, "serverTime": now }),
        cors.as_deref(),
    )
}

pub(super) async fn pending_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Query(query): Query<PendingQuery>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client, app) = match authenticate_publish_request(&state, auth).await {
        Ok(ctx) => ctx,
        Err(response) => return *response,
    };
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let dispatch_hub = hub(app);
    dispatch_hub.record_heartbeat(&client.name, None, now);
    let (jobs, metrics_jobs) = dispatch_hub.wait_for_pending(query.wait_ms).await;
    json_response(
        StatusCode::OK,
        json!({ "jobs": jobs, "metricsJobs": metrics_jobs }),
        cors.as_deref(),
    )
}

pub(super) async fn job_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(job_id): Path<String>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, _client, app) = match authenticate_publish_request(&state, auth).await {
        Ok(ctx) => ctx,
        Err(response) => return *response,
    };
    let Some(job) = hub(app).get_job(&job_id) else {
        return error_response(
            StatusCode::NOT_FOUND,
            "publish-job-not-found",
            "Active publish job not found",
            cors.as_deref(),
        );
    };
    json_response(StatusCode::OK, json!({ "job": job }), cors.as_deref())
}

pub(super) async fn job_asset_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path((job_id, asset_id)): Path<(String, String)>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, _client, app) = match authenticate_publish_request(&state, auth).await {
        Ok(ctx) => ctx,
        Err(response) => return *response,
    };
    let Some((asset_path, mime_type)) = hub(app).resolve_job_asset(&job_id, &asset_id) else {
        return error_response(
            StatusCode::NOT_FOUND,
            "publish-asset-not-found",
            "Approved asset not found for publish job",
            cors.as_deref(),
        );
    };
    let bytes = match fs::read(&asset_path) {
        Ok(bytes) => bytes,
        Err(error) => {
            return error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "publish-asset-read-failed",
                &error.to_string(),
                cors.as_deref(),
            );
        }
    };
    let mut response = (StatusCode::OK, bytes).into_response();
    if let Ok(ct) = HeaderValue::from_str(&mime_type) {
        response.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    if let Some(origin) = cors.as_deref() {
        apply_cors_headers(&mut response, origin);
    }
    response
}

pub(super) async fn clipboard_stage_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(job_id): Path<String>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, _client, app) = match authenticate_publish_request(&state, auth).await {
        Ok(ctx) => ctx,
        Err(response) => return *response,
    };
    if !hub(app).is_job_active(&job_id) {
        return error_response(
            StatusCode::NOT_FOUND,
            "publish-job-not-active",
            "Clipboard staging requires an active publish job",
            cors.as_deref(),
        );
    }
    let payload: ClipboardStagePayload =
        match parse_json_body(request, MAX_CLIPBOARD_BODY_BYTES).await {
            Ok(parsed) => parsed,
            Err((status, code, message)) => {
                return error_response(status, code, &message, cors.as_deref());
            }
        };
    let result = crate::foundation::blocking::run(move || {
        clipboard_bridge::stage_rich_clipboard(payload.html.as_deref(), &payload.plain_text)
    })
    .await;
    match result {
        Ok(()) => json_response(StatusCode::OK, json!({ "ok": true }), cors.as_deref()),
        Err(err) => error_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "publish-clipboard-failed",
            &err,
            cors.as_deref(),
        ),
    }
}

pub(super) async fn clipboard_restore_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(job_id): Path<String>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, _client, app) = match authenticate_publish_request(&state, auth).await {
        Ok(ctx) => ctx,
        Err(response) => return *response,
    };
    if !hub(app).is_job_active(&job_id) {
        return error_response(
            StatusCode::NOT_FOUND,
            "publish-job-not-active",
            "Clipboard restore requires an active publish job",
            cors.as_deref(),
        );
    }
    let _ = crate::foundation::blocking::run(clipboard_bridge::restore_previous_clipboard).await;
    json_response(StatusCode::OK, json!({ "ok": true }), cors.as_deref())
}

pub(super) async fn report_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(job_id): Path<String>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, client, app) = match authenticate_publish_request(&state, auth).await {
        Ok(ctx) => ctx,
        Err(response) => return *response,
    };
    let report: PublishJobReport = match parse_json_body(request, MAX_REPORT_BODY_BYTES).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
    };
    match apply_job_report(
        app,
        &job_id,
        PublishDeliveryChannel::BrowserExtension,
        report,
    )
    .await
    {
        Ok(update) => {
            audit::record_audit(
                &state.pool,
                state.app.as_ref(),
                AuditEvent {
                    client_id: Some(&client.id),
                    client_name: &client.name,
                    surface: GatewayClientSurface::LocalBridge,
                    operation: GatewayAuditOperation::PublishDispatch,
                    space_id: Some(&update.space_id),
                    outcome: GatewayAuditOutcome::Ok,
                    summary: Some(update.status.as_str()),
                },
            )
            .await;
            json_response(StatusCode::OK, json!({ "update": update }), cors.as_deref())
        }
        Err(message) => error_response(
            StatusCode::NOT_FOUND,
            "publish-report-failed",
            &message,
            cors.as_deref(),
        ),
    }
}

pub(super) async fn metrics_report_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(sync_id): Path<String>,
    request: Request<Body>,
) -> Response {
    let auth = extract_bridge_auth(&state, &request);
    let (cors, _client, app) = match authenticate_publish_request(&state, auth).await {
        Ok(ctx) => ctx,
        Err(response) => return *response,
    };
    let report: MetricsSyncReport = match parse_json_body(request, MAX_REPORT_BODY_BYTES).await {
        Ok(parsed) => parsed,
        Err((status, code, message)) => {
            return error_response(status, code, &message, cors.as_deref());
        }
    };
    match apply_metrics_sync_report(app, &sync_id, report).await {
        Ok(update) => json_response(StatusCode::OK, json!({ "update": update }), cors.as_deref()),
        Err(message) => error_response(
            StatusCode::NOT_FOUND,
            "publish-metrics-report-failed",
            &message,
            cors.as_deref(),
        ),
    }
}
