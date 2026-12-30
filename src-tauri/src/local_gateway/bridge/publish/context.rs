use axum::{
    body::Body,
    http::{Request, StatusCode},
    response::Response,
};
use serde::de::DeserializeOwned;
use serde_json::Value;
use tauri::AppHandle;

use super::super::super::{
    contracts::{GatewayAuditOperation, GatewayAuditOutcome, GatewayClient},
    http_state::GatewayHttpState,
};
use super::super::http::{
    authenticate_bridge_token, json_response, parse_json_body, record_bridge_audit, reject,
    require_allowed_space, require_app_handle, BridgeRejection,
};
use crate::spaces::publishing::{
    queue::{hub::hub, job::QueuedPublishJob},
    requests::PublishReportError,
};

#[derive(Clone, Copy, Eq, PartialEq)]
pub(super) enum PublishAccess {
    Read,
    Mutate,
}

#[derive(Clone, Copy, Eq, PartialEq)]
pub(super) enum JobRequirement {
    Any,
    ActiveOnly,
}

pub(super) struct PublishContext<'a> {
    pub(super) cors: Option<String>,
    pub(super) client: GatewayClient,
    pub(super) app: &'a AppHandle,
}

impl PublishContext<'_> {
    pub(super) fn ok(&self, body: Value) -> Response {
        json_response(StatusCode::OK, body, self.cors.as_deref())
    }

    pub(super) fn err(&self, status: StatusCode, code: &str, message: &str) -> BridgeRejection {
        reject(status, code, message, self.cors.as_deref())
    }

    pub(super) fn not_found(&self, code: &str, msg: &str) -> BridgeRejection {
        self.err(StatusCode::NOT_FOUND, code, msg)
    }

    pub(super) fn internal(&self, code: &str, msg: &str) -> BridgeRejection {
        self.err(StatusCode::INTERNAL_SERVER_ERROR, code, msg)
    }

    pub(super) fn report_err(&self, error: PublishReportError, code: &str) -> BridgeRejection {
        let status = match error {
            PublishReportError::Invalid(_) => StatusCode::BAD_REQUEST,
            PublishReportError::NotFound(_) => StatusCode::NOT_FOUND,
            PublishReportError::Forbidden(_) => StatusCode::FORBIDDEN,
            PublishReportError::Conflict(_) => StatusCode::CONFLICT,
            PublishReportError::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        };
        self.err(status, code, error.message())
    }

    pub(super) async fn parse_body<T: DeserializeOwned>(
        &self,
        request: Request<Body>,
        max_bytes: usize,
    ) -> Result<T, BridgeRejection> {
        parse_json_body(request, max_bytes)
            .await
            .map_err(|(status, code, msg)| self.err(status, code, &msg))
    }

    pub(super) async fn audit(
        &self,
        state: &GatewayHttpState,
        space_id: Option<&str>,
        outcome: GatewayAuditOutcome,
        summary: Option<&str>,
    ) {
        let op = GatewayAuditOperation::PublishDispatch;
        record_bridge_audit(state, &self.client, op, space_id, outcome, summary).await;
    }

    pub(super) async fn require_space(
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

    pub(super) async fn authorize_job(
        &self,
        state: &GatewayHttpState,
        job_id: &str,
        requirement: JobRequirement,
    ) -> Result<QueuedPublishJob, BridgeRejection> {
        let dispatch_hub = hub(self.app);
        let job = dispatch_hub.job(job_id).ok_or_else(|| {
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

pub(super) async fn authenticate_publish<'a>(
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
