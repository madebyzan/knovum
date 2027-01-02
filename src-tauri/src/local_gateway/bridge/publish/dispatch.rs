use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderValue, Request, StatusCode},
    response::Response,
};
use serde::Deserialize;
use serde_json::json;
use tokio_util::io::ReaderStream;

use super::super::super::{contracts::GatewayAuditOutcome, http_state::GatewayHttpState};
use super::super::http::{extract_bridge_auth, BridgeRejection};
use super::context::{authenticate_publish, JobRequirement, PublishAccess};
use crate::{
    foundation::local_http::apply_cors_headers,
    spaces::publishing::{
        chrome::clipboard_bridge,
        contracts::PublishDeliveryChannel,
        delivery::job_report::{
            apply_job_report_with_context, resolve_job_context, PublishJobReport,
        },
        metrics::sync::{apply_metrics_sync_report, MetricsSyncReport},
        queue::hub::hub,
    },
};

const MAX_REPORT_BODY_BYTES: usize = 6 * 1024 * 1024;
const MAX_CLIPBOARD_BODY_BYTES: usize = 2 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(in crate::local_gateway::bridge) struct PendingQuery {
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

pub(in crate::local_gateway::bridge) async fn heartbeat_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Read).await?;
    let payload: HeartbeatPayload = ctx.parse_body(request, 4 * 1024).await?;
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    hub(ctx.app).record_heartbeat(&ctx.client.name, payload.extension_version.as_deref(), now);
    Ok(ctx.ok(json!({
        "ok": true,
        "serverTime": now,
        "companionExtensionVersion": state.version,
    })))
}

pub(in crate::local_gateway::bridge) async fn pending_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Query(query): Query<PendingQuery>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Mutate).await?;
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let dispatch_hub = hub(ctx.app);
    dispatch_hub.record_heartbeat(&ctx.client.name, None, now);
    let allowed = ctx.client.allowed_space_set();
    let (jobs, metrics_jobs) = dispatch_hub
        .wait_for_pending(query.wait_ms, allowed.as_ref())
        .await;
    Ok(ctx.ok(json!({ "jobs": jobs, "metricsJobs": metrics_jobs })))
}

pub(in crate::local_gateway::bridge) async fn job_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(job_id): Path<String>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Read).await?;
    let job = ctx
        .authorize_job(&state, &job_id, JobRequirement::Any)
        .await?;
    Ok(ctx.ok(json!({ "job": job })))
}

pub(in crate::local_gateway::bridge) async fn job_asset_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path((job_id, asset_id)): Path<(String, String)>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Read).await?;
    ctx.authorize_job(&state, &job_id, JobRequirement::Any)
        .await?;
    let (asset_path, mime_type) = hub(ctx.app)
        .resolve_job_asset(&job_id, &asset_id)
        .ok_or_else(|| {
            ctx.not_found(
                "publish-asset-not-found",
                "Approved asset not found for publish job",
            )
        })?;
    let file = tokio::fs::File::open(&asset_path)
        .await
        .map_err(|e| ctx.internal("publish-asset-read-failed", &e.to_string()))?;
    let content_len = file.metadata().await.ok().map(|meta| meta.len());
    let mut response = Response::new(Body::from_stream(ReaderStream::new(file)));
    *response.status_mut() = StatusCode::OK;
    if let Ok(ct) = HeaderValue::from_str(&mime_type) {
        response.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    if let Some(len) = content_len.and_then(|v| HeaderValue::from_str(&v.to_string()).ok()) {
        response.headers_mut().insert(header::CONTENT_LENGTH, len);
    }
    if let Some(origin) = ctx.cors.as_deref() {
        apply_cors_headers(&mut response, origin);
    }
    Ok(response)
}

pub(in crate::local_gateway::bridge) async fn clipboard_stage_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(job_id): Path<String>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Mutate).await?;
    ctx.authorize_job(&state, &job_id, JobRequirement::ActiveOnly)
        .await?;
    let payload: ClipboardStagePayload = ctx.parse_body(request, MAX_CLIPBOARD_BODY_BYTES).await?;
    crate::foundation::blocking::run(move || {
        clipboard_bridge::stage_rich_clipboard(
            &job_id,
            payload.html.as_deref(),
            &payload.plain_text,
        )
    })
    .await
    .map_err(|e| ctx.internal("publish-clipboard-failed", &e))?;
    Ok(ctx.ok(json!({ "ok": true })))
}

pub(in crate::local_gateway::bridge) async fn clipboard_restore_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(job_id): Path<String>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Mutate).await?;
    ctx.authorize_job(&state, &job_id, JobRequirement::ActiveOnly)
        .await?;
    let _ = crate::foundation::blocking::run(move || {
        clipboard_bridge::restore_previous_clipboard(&job_id)
    })
    .await;
    Ok(ctx.ok(json!({ "ok": true })))
}

pub(in crate::local_gateway::bridge) async fn report_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(job_id): Path<String>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Mutate).await?;
    let job_ctx = resolve_job_context(ctx.app, &job_id)
        .await
        .map_err(|e| ctx.internal("publish-job-lookup-failed", &e))?
        .ok_or_else(|| ctx.not_found("publish-job-not-found", "Active publish job not found"))?;
    ctx.require_space(&state, &job_ctx.space_id).await?;
    let report: PublishJobReport = ctx.parse_body(request, MAX_REPORT_BODY_BYTES).await?;
    let channel = PublishDeliveryChannel::BrowserExtension;
    let update = apply_job_report_with_context(ctx.app, &job_id, job_ctx, channel, report)
        .await
        .map_err(|e| ctx.report_err(e, "publish-report-failed"))?;
    let ok = GatewayAuditOutcome::Ok;
    ctx.audit(
        &state,
        Some(&update.space_id),
        ok,
        Some(update.status.as_str()),
    )
    .await;
    Ok(ctx.ok(json!({ "update": update })))
}

pub(in crate::local_gateway::bridge) async fn metrics_report_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(sync_id): Path<String>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Mutate).await?;
    let spaces = hub(ctx.app).metrics_job_spaces(&sync_id).ok_or_else(|| {
        ctx.not_found(
            "publish-metrics-job-not-found",
            "Active metrics sync job not found",
        )
    })?;
    for space_id in &spaces {
        ctx.require_space(&state, space_id).await?;
    }
    let report: MetricsSyncReport = ctx.parse_body(request, MAX_REPORT_BODY_BYTES).await?;
    let update = apply_metrics_sync_report(ctx.app, &sync_id, report)
        .await
        .map_err(|e| ctx.report_err(e, "publish-metrics-report-failed"))?;
    ctx.audit(
        &state,
        None,
        GatewayAuditOutcome::Ok,
        Some("metrics_sync_report"),
    )
    .await;
    Ok(ctx.ok(json!({ "update": update })))
}
