use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use axum::{
    body::Body,
    http::{header, HeaderValue, Method, Request, StatusCode},
    response::Response,
};
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
};
use serde_json::Value;
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use super::{
    audit::{self, AuditEvent},
    contracts::{GatewayAuditOperation, GatewayAuditOutcome, GatewayClient, GatewayClientSurface},
    credentials, oauth,
    server::GatewayHttpState,
};
use crate::{
    foundation::local_http::{
        check_origin, extract_bearer, read_bounded_body_parts, validate_host, OriginPolicy,
        OriginVerdict, DEFAULT_MAX_BODY_BYTES,
    },
    spaces::agent_mcp_server::SpaceMcpServer,
};

struct CachedMcpService {
    policy_digest: String,
    cancellation: CancellationToken,
    service: Arc<StreamableHttpService<SpaceMcpServer, LocalSessionManager>>,
}

#[derive(Clone, Default)]
pub(super) struct McpServicePool {
    entries: Arc<Mutex<HashMap<String, CachedMcpService>>>,
}

impl McpServicePool {
    pub(super) fn resolve_service(
        &self,
        app: &AppHandle,
        client: &GatewayClient,
    ) -> Arc<StreamableHttpService<SpaceMcpServer, LocalSessionManager>> {
        let digest = policy_digest(client);
        let mut guard = self
            .entries
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(existing) = guard.get(&client.id) {
            if existing.policy_digest == digest && !existing.cancellation.is_cancelled() {
                return Arc::clone(&existing.service);
            }
            existing.cancellation.cancel();
        }
        let cancellation = CancellationToken::new();
        let app_handle = app.clone();
        let policy = client.to_mcp_policy();
        let service = Arc::new(StreamableHttpService::new(
            move || {
                Ok(SpaceMcpServer::for_external_client(
                    app_handle.clone(),
                    policy.clone(),
                ))
            },
            Default::default(),
            StreamableHttpServerConfig::default().with_cancellation_token(cancellation.clone()),
        ));
        guard.insert(
            client.id.clone(),
            CachedMcpService {
                policy_digest: digest,
                cancellation,
                service: Arc::clone(&service),
            },
        );
        service
    }

    pub(super) fn evict(&self, client_id: &str) {
        let mut guard = self
            .entries
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(removed) = guard.remove(client_id) {
            removed.cancellation.cancel();
        }
    }

    pub(super) fn clear(&self) {
        let mut guard = self
            .entries
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        for (_, entry) in guard.drain() {
            entry.cancellation.cancel();
        }
    }
}

pub(super) async fn handle_mcp_request(
    state: Arc<GatewayHttpState>,
    request: Request<Body>,
) -> Result<Response, StatusCode> {
    if matches!(
        check_origin(&request, &OriginPolicy::DenyAll),
        OriginVerdict::Rejected
    ) {
        return Err(StatusCode::FORBIDDEN);
    }
    if !validate_host(&request, &state.expected_host) {
        return Err(StatusCode::FORBIDDEN);
    }
    let Some(token) = extract_bearer(&request).map(str::to_owned) else {
        // Unauthenticated RFC 9728 discovery probes must not trip auth_fail_limiter or audit logs.
        return Ok(unauthorized_with_challenge(&state, None));
    };
    let client = match authenticate_mcp_bearer(&state, &token).await {
        Ok(client) => client,
        Err(reason) => return Ok(reject_mcp_auth(&state, &reason).await),
    };
    if let Err(retry_after) = state.mcp_limiter.check(&client.id) {
        let mut resp = Response::new(Body::empty());
        *resp.status_mut() = StatusCode::TOO_MANY_REQUESTS;
        if let Ok(value) = HeaderValue::from_str(&retry_after.to_string()) {
            resp.headers_mut().insert(header::RETRY_AFTER, value);
        }
        return Ok(resp);
    }
    credentials::touch_last_used(&state.pool, &client.id, client.last_used_at).await;

    let method = request.method().clone();
    let (parts, body) = request.into_parts();
    let bytes = read_bounded_body_parts(&parts.headers, body, DEFAULT_MAX_BODY_BYTES).await?;
    let (rpc_label, rpc_space_id) = if method == Method::POST {
        extract_rpc_metadata(&bytes)
    } else {
        (None, None)
    };
    let Some(app) = state.app.as_ref() else {
        return Err(StatusCode::SERVICE_UNAVAILABLE);
    };
    let service = state.mcp_pool.resolve_service(app, &client);
    let forwarded = Request::from_parts(parts, Body::from(bytes));
    let response = service.handle(forwarded).await.map(Body::new);
    if matches!(method, Method::POST | Method::DELETE) {
        let outcome = if response.status().is_success() {
            GatewayAuditOutcome::Ok
        } else {
            GatewayAuditOutcome::Error
        };
        let summary = match rpc_label {
            Some(label) => format!("{label} ({})", response.status().as_u16()),
            None => format!("{} {}", method.as_str(), response.status().as_u16()),
        };
        audit::record_audit(
            &state.pool,
            state.app.as_ref(),
            AuditEvent {
                client_id: Some(&client.id),
                client_name: &client.name,
                surface: GatewayClientSurface::ExternalMcp,
                operation: GatewayAuditOperation::McpRpc,
                space_id: rpc_space_id.as_deref(),
                outcome,
                summary: Some(&summary),
            },
        )
        .await;
    }
    Ok(response)
}

async fn authenticate_mcp_bearer(
    state: &GatewayHttpState,
    token: &str,
) -> Result<GatewayClient, String> {
    if token.starts_with(credentials::TOKEN_PREFIX) {
        return credentials::authenticate_token(
            &state.pool,
            token,
            GatewayClientSurface::ExternalMcp,
        )
        .await;
    }
    if token.starts_with(oauth::tokens::ACCESS_TOKEN_PREFIX) {
        let now = crate::foundation::clock::unix_time_millis()?;
        return oauth::tokens::authenticate_oauth_access_token(&state.pool, token, now).await;
    }
    Err("gateway-token-invalid".into())
}

async fn reject_mcp_auth(state: &GatewayHttpState, reason: &str) -> Response {
    let expired = reason == "gateway-token-expired";
    if !expired {
        if let Err(retry_after) = state.auth_fail_limiter.check("mcp") {
            let mut resp = Response::new(Body::empty());
            *resp.status_mut() = StatusCode::TOO_MANY_REQUESTS;
            if let Ok(value) = HeaderValue::from_str(&retry_after.to_string()) {
                resp.headers_mut().insert(header::RETRY_AFTER, value);
            }
            return resp;
        }
    }
    audit::record_audit(
        &state.pool,
        state.app.as_ref(),
        AuditEvent {
            client_id: None,
            client_name: "unauthenticated",
            surface: GatewayClientSurface::ExternalMcp,
            operation: GatewayAuditOperation::McpAuth,
            space_id: None,
            outcome: GatewayAuditOutcome::Denied,
            summary: Some(reason),
        },
    )
    .await;
    let description = if expired {
        "The access token expired"
    } else {
        "The access token is invalid"
    };
    unauthorized_with_challenge(state, Some(description))
}

fn unauthorized_with_challenge(
    state: &GatewayHttpState,
    invalid_token_description: Option<&str>,
) -> Response {
    let metadata_url = oauth::protocol::protected_resource_metadata_url(state);
    let challenge = match invalid_token_description {
        Some(description) => format!(
            "Bearer error=\"invalid_token\", error_description=\"{description}\", resource_metadata=\"{metadata_url}\""
        ),
        None => format!("Bearer resource_metadata=\"{metadata_url}\""),
    };
    let mut resp = match invalid_token_description {
        Some(description) => {
            let body = serde_json::json!({
                "error": "invalid_token",
                "error_description": description,
            });
            let bytes = serde_json::to_vec(&body).unwrap_or_else(|_| b"{}".to_vec());
            let mut r = Response::new(Body::from(bytes));
            r.headers_mut().insert(
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/json"),
            );
            oauth::protocol::apply_no_store_headers(&mut r);
            r
        }
        None => Response::new(Body::empty()),
    };
    *resp.status_mut() = StatusCode::UNAUTHORIZED;
    if let Ok(value) = HeaderValue::from_str(&challenge) {
        resp.headers_mut().insert(header::WWW_AUTHENTICATE, value);
    }
    resp
}

fn extract_rpc_metadata(bytes: &[u8]) -> (Option<String>, Option<String>) {
    let Ok(parsed) = serde_json::from_slice::<Value>(bytes) else {
        return (None, None);
    };
    let method = parsed.get("method").and_then(Value::as_str);
    let tool = parsed
        .get("params")
        .and_then(|p| p.get("name"))
        .and_then(Value::as_str);
    let space_id = parsed
        .get("params")
        .and_then(|p| p.get("arguments"))
        .and_then(|a| a.get("spaceId"))
        .and_then(Value::as_str)
        .map(str::to_owned);
    let label = match (method, tool) {
        (Some("tools/call"), Some(name)) => Some(format!("tools/call:{name}")),
        (Some(m), _) => Some(m.to_owned()),
        _ => None,
    };
    (label, space_id)
}

fn policy_digest(client: &GatewayClient) -> String {
    format!(
        "{}:{}:{}:{:?}",
        client.updated_at,
        client.name,
        client.access_level.as_str(),
        client.allowed_space_ids
    )
}
