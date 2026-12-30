use axum::{
    body::Body,
    extract::Json,
    http::{header, HeaderMap, HeaderValue, Request, StatusCode},
    response::{IntoResponse, Response},
};
use serde_json::{json, Value};
use tauri::AppHandle;

use super::super::{
    audit::{self, AuditEvent},
    contracts::{GatewayAuditOperation, GatewayAuditOutcome, GatewayClient, GatewayClientSurface},
    credentials,
    http_state::GatewayHttpState,
};
use crate::foundation::{
    app_error::{AppError, AppErrorCode},
    local_http::{
        apply_cors_headers, check_origin, extract_bearer, read_bounded_body, validate_host,
        OriginPolicy, OriginVerdict,
    },
};

pub(super) fn extract_bridge_auth(
    state: &GatewayHttpState,
    request: &Request<Body>,
) -> Result<(Option<String>, String), Box<Response>> {
    let cors = verify_bridge_envelope(state, request)
        .map_err(|status| Box::new(origin_rejected_response(status)))?;
    let Some(token) = extract_bearer(request).map(str::to_owned) else {
        return Err(Box::new(error_response(
            StatusCode::UNAUTHORIZED,
            "bridge-unauthorized",
            "Missing Bearer token",
            cors.as_deref(),
        )));
    };
    Ok((cors, token))
}

pub(super) async fn authenticate_bridge_token(
    state: &GatewayHttpState,
    auth: Result<(Option<String>, String), Box<Response>>,
) -> Result<(Option<String>, GatewayClient), Box<Response>> {
    let (cors, token) = auth?;
    if !token.starts_with(credentials::TOKEN_PREFIX) {
        return Err(Box::new(
            reject_unauthenticated(state, cors.as_deref(), "gateway-token-invalid").await,
        ));
    }
    let client = match credentials::authenticate_token(
        &state.pool,
        &token,
        GatewayClientSurface::LocalBridge,
    )
    .await
    {
        Ok(client) => client,
        Err(reason) => {
            return Err(Box::new(
                reject_unauthenticated(state, cors.as_deref(), &reason).await,
            ));
        }
    };
    if let Err(retry_after) = state.bridge_limiter.check(&client.id) {
        return Err(Box::new(rate_limited_response(
            "bridge-rate-limited",
            "Rate limit exceeded",
            retry_after,
            cors.as_deref(),
        )));
    }
    credentials::touch_last_used(&state.pool, &client.id, client.last_used_at).await;
    Ok((cors, client))
}

pub(super) fn require_app_handle<'a>(
    state: &'a GatewayHttpState,
    cors_origin: Option<&str>,
) -> Result<&'a AppHandle, Box<Response>> {
    state.app.as_ref().ok_or_else(|| {
        Box::new(error_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "bridge-runtime-unavailable",
            "Desktop app runtime unavailable",
            cors_origin,
        ))
    })
}

pub(super) fn origin_rejected_response(status: StatusCode) -> Response {
    error_response(
        status,
        "bridge-origin-rejected",
        "Origin or Host rejected",
        None,
    )
}

async fn reject_unauthenticated(
    state: &GatewayHttpState,
    cors_origin: Option<&str>,
    reason: &str,
) -> Response {
    if let Err(retry_after) = state.auth_fail_limiter.check("bridge") {
        return rate_limited_response(
            "bridge-rate-limited",
            "Too many failed authentication attempts",
            retry_after,
            cors_origin,
        );
    }
    audit::record_audit(
        &state.pool,
        state.app.as_ref(),
        AuditEvent {
            client_id: None,
            client_name: "unauthenticated",
            surface: GatewayClientSurface::LocalBridge,
            operation: GatewayAuditOperation::BridgeAuth,
            space_id: None,
            outcome: GatewayAuditOutcome::Denied,
            summary: Some(reason),
        },
    )
    .await;
    error_response(
        StatusCode::UNAUTHORIZED,
        "bridge-unauthorized",
        "Invalid or unauthorized token",
        cors_origin,
    )
}

pub(super) fn verify_bridge_envelope(
    state: &GatewayHttpState,
    request: &Request<Body>,
) -> Result<Option<String>, StatusCode> {
    let allowlist = state
        .allowed_extension_ids
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let cors_origin = match check_origin(request, &OriginPolicy::AllowExtensionIds(&allowlist)) {
        OriginVerdict::Allowed { cors_origin } => cors_origin,
        OriginVerdict::Rejected => return Err(StatusCode::FORBIDDEN),
    };
    drop(allowlist);
    if !validate_host(request, &state.expected_host) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(cors_origin)
}

pub(super) async fn parse_json_body<T: serde::de::DeserializeOwned>(
    request: Request<Body>,
    max_bytes: usize,
) -> Result<T, (StatusCode, &'static str, String)> {
    let bytes = read_bounded_body(request, max_bytes)
        .await
        .map_err(|status| {
            (
                status,
                "bridge-payload-too-large",
                "Request payload exceeds limit".into(),
            )
        })?;
    serde_json::from_slice(&bytes).map_err(|error| {
        (
            StatusCode::BAD_REQUEST,
            "bridge-invalid-json",
            error.to_string(),
        )
    })
}

pub(super) fn extract_idempotency_key(headers: &HeaderMap) -> Option<String> {
    headers
        .get("idempotency-key")
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

pub(super) fn map_domain_error(error: &AppError) -> (StatusCode, &'static str, String) {
    if error.message.starts_with("mutation-id-conflict:") {
        return (
            StatusCode::CONFLICT,
            "bridge-idempotency-conflict",
            error.message.clone(),
        );
    }
    match error.code {
        AppErrorCode::Forbidden => (
            StatusCode::FORBIDDEN,
            "bridge-forbidden",
            error.message.clone(),
        ),
        AppErrorCode::InvalidRequest
        | AppErrorCode::InvalidArgument
        | AppErrorCode::ActionInputInvalid => (
            StatusCode::BAD_REQUEST,
            "bridge-invalid-request",
            error.message.clone(),
        ),
        AppErrorCode::RateLimited => (
            StatusCode::TOO_MANY_REQUESTS,
            "bridge-rate-limited",
            error.message.clone(),
        ),
        AppErrorCode::Internal => (
            StatusCode::INTERNAL_SERVER_ERROR,
            "bridge-internal-error",
            "Internal gateway error".into(),
        ),
        _ => (
            StatusCode::BAD_REQUEST,
            "bridge-operation-failed",
            error.message.clone(),
        ),
    }
}

pub(super) fn rate_limited_response(
    code: &str,
    message: &str,
    retry_after_secs: u64,
    cors_origin: Option<&str>,
) -> Response {
    let mut response = error_response(StatusCode::TOO_MANY_REQUESTS, code, message, cors_origin);
    if let Ok(value) = HeaderValue::from_str(&retry_after_secs.to_string()) {
        response.headers_mut().insert(header::RETRY_AFTER, value);
    }
    response
}

pub(super) fn json_response(
    status: StatusCode,
    body: Value,
    cors_origin: Option<&str>,
) -> Response {
    let mut response = (status, Json(body)).into_response();
    if let Some(origin) = cors_origin {
        apply_cors_headers(&mut response, origin);
    }
    response
}

pub(super) fn error_response(
    status: StatusCode,
    code: &str,
    message: &str,
    cors_origin: Option<&str>,
) -> Response {
    json_response(
        status,
        json!({ "error": { "code": code, "message": message } }),
        cors_origin,
    )
}

pub(super) struct BridgeRejection(Box<Response>);

impl IntoResponse for BridgeRejection {
    fn into_response(self) -> Response {
        *self.0
    }
}

impl From<Box<Response>> for BridgeRejection {
    fn from(resp: Box<Response>) -> Self {
        Self(resp)
    }
}

pub(super) fn reject(
    status: StatusCode,
    code: &str,
    message: &str,
    cors: Option<&str>,
) -> BridgeRejection {
    BridgeRejection(Box::new(error_response(status, code, message, cors)))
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

pub(super) async fn require_allowed_space(
    state: &GatewayHttpState,
    client: &GatewayClient,
    operation: GatewayAuditOperation,
    space_id: &str,
    cors_origin: Option<&str>,
) -> Result<(), BridgeRejection> {
    if client
        .allowed_space_set()
        .is_some_and(|allowed| !allowed.contains(space_id))
    {
        record_bridge_audit(
            state,
            client,
            operation,
            Some(space_id),
            GatewayAuditOutcome::Denied,
            Some("space outside client allowlist"),
        )
        .await;
        return Err(reject(
            StatusCode::FORBIDDEN,
            "bridge-space-forbidden",
            "Client is not authorized to access this Space",
            cors_origin,
        ));
    }
    Ok(())
}
