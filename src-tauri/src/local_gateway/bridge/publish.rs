use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderValue, Request, StatusCode},
    response::Response,
};
use serde::{de::DeserializeOwned, Deserialize};
use serde_json::{json, Value};
use tauri::AppHandle;
use tokio_util::io::ReaderStream;

use super::super::{
    contracts::{GatewayAuditOperation, GatewayAuditOutcome, GatewayClient},
    server::GatewayHttpState,
};
use super::http::{
    authenticate_bridge_token, extract_bridge_auth, json_response, parse_json_body,
    record_bridge_audit, reject, require_allowed_space, require_app_handle, BridgeRejection,
};
use crate::{
    foundation::local_http::apply_cors_headers,
    spaces::publishing::{
        clipboard_bridge,
        contracts::{PublishDeliveryChannel, PublishReportError},
        dispatch_queue::hub,
        job_report::{apply_job_report_with_context, resolve_job_context, PublishJobReport},
        metrics_sync::{apply_metrics_sync_report, MetricsSyncReport},
        queued_job::QueuedPublishJob,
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

#[derive(Clone, Copy, Eq, PartialEq)]
enum PublishAccess {
    Read,
    Mutate,
}

#[derive(Clone, Copy, Eq, PartialEq)]
enum JobRequirement {
    Any,
    ActiveOnly,
}

struct PublishContext<'a> {
    cors: Option<String>,
    client: GatewayClient,
    app: &'a AppHandle,
}

impl PublishContext<'_> {
    fn ok(&self, body: Value) -> Response {
        json_response(StatusCode::OK, body, self.cors.as_deref())
    }

    fn err(&self, status: StatusCode, code: &str, message: &str) -> BridgeRejection {
        reject(status, code, message, self.cors.as_deref())
    }

    fn not_found(&self, code: &str, msg: &str) -> BridgeRejection {
        self.err(StatusCode::NOT_FOUND, code, msg)
    }

    fn internal(&self, code: &str, msg: &str) -> BridgeRejection {
        self.err(StatusCode::INTERNAL_SERVER_ERROR, code, msg)
    }

    fn report_err(&self, error: PublishReportError, code: &str) -> BridgeRejection {
        let status = match error {
            PublishReportError::NotFound(_) => StatusCode::NOT_FOUND,
            PublishReportError::Forbidden(_) => StatusCode::FORBIDDEN,
            PublishReportError::Conflict(_) => StatusCode::CONFLICT,
            PublishReportError::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        };
        self.err(status, code, error.message())
    }

    async fn parse_body<T: DeserializeOwned>(
        &self,
        request: Request<Body>,
        max_bytes: usize,
    ) -> Result<T, BridgeRejection> {
        parse_json_body(request, max_bytes)
            .await
            .map_err(|(status, code, msg)| self.err(status, code, &msg))
    }

    async fn audit(
        &self,
        state: &GatewayHttpState,
        space_id: Option<&str>,
        outcome: GatewayAuditOutcome,
        summary: Option<&str>,
    ) {
        let op = GatewayAuditOperation::PublishDispatch;
        record_bridge_audit(state, &self.client, op, space_id, outcome, summary).await;
    }

    async fn require_space(
        &self,
        state: &GatewayHttpState,
        space_id: &str,
    ) -> Result<(), BridgeRejection> {
        require_allowed_space(
            state,
            &self.client,
            GatewayAuditOperation::PublishDispatch,
            space_id,
            self.cors.as_deref(),
        )
        .await
    }

    async fn authorize_job(
        &self,
        state: &GatewayHttpState,
        job_id: &str,
        requirement: JobRequirement,
    ) -> Result<QueuedPublishJob, BridgeRejection> {
        let dispatch_hub = hub(self.app);
        let job = dispatch_hub.get_job(job_id).ok_or_else(|| {
            self.not_found("publish-job-not-found", "Active publish job not found")
        })?;
        self.require_space(state, &job.space_id).await?;
        if requirement == JobRequirement::ActiveOnly && !dispatch_hub.is_job_active(job_id) {
            return Err(self.not_found(
                "publish-job-not-active",
                "Operation requires an active publish job",
            ));
        }
        Ok(job)
    }
}

async fn authenticate_publish<'a>(
    state: &'a GatewayHttpState,
    auth: Result<(Option<String>, String), Box<Response>>,
    access: PublishAccess,
) -> Result<PublishContext<'a>, BridgeRejection> {
    let (cors, client) = authenticate_bridge_token(state, auth).await?;
    let app = require_app_handle(state, cors.as_deref())?;
    let ctx = PublishContext { cors, client, app };
    if access == PublishAccess::Mutate && !ctx.client.allows_capture() {
        let denied = GatewayAuditOutcome::Denied;
        ctx.audit(
            state,
            None,
            denied,
            Some("client access level is read_only"),
        )
        .await;
        return Err(ctx.err(
            StatusCode::FORBIDDEN,
            "bridge-publish-forbidden",
            "Client access level does not allow publishing operations",
        ));
    }
    Ok(ctx)
}

pub(super) async fn heartbeat_handler(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Read).await?;
    let payload: HeartbeatPayload = ctx.parse_body(request, 4 * 1024).await?;
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    hub(ctx.app).record_heartbeat(&ctx.client.name, payload.extension_version.as_deref(), now);
    Ok(ctx.ok(json!({ "ok": true, "serverTime": now })))
}

pub(super) async fn pending_handler(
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

pub(super) async fn job_handler(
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

pub(super) async fn job_asset_handler(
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

pub(super) async fn clipboard_stage_handler(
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

pub(super) async fn clipboard_restore_handler(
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

pub(super) async fn report_handler(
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

pub(super) async fn metrics_report_handler(
    State(state): State<Arc<GatewayHttpState>>,
    Path(sync_id): Path<String>,
    request: Request<Body>,
) -> Result<Response, BridgeRejection> {
    let auth = extract_bridge_auth(&state, &request);
    let ctx = authenticate_publish(&state, auth, PublishAccess::Mutate).await?;
    let spaces = hub(ctx.app)
        .get_metrics_job_spaces(&sync_id)
        .ok_or_else(|| {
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
