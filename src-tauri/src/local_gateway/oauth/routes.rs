use std::{collections::HashMap, sync::Arc};

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    response::Response,
    routing::{get, post},
    Router,
};
use serde_json::json;

use super::{
    super::{
        audit::{self, AuditEvent},
        contracts::{
            GatewayAuditOperation, GatewayAuditOutcome, GatewayClientSurface,
            LocalGatewayChangeKind,
        },
        server::{emit_gateway_change, GatewayHttpState},
    },
    protocol::{
        apply_no_store_headers, issuer_url, json_no_store, oauth_error, rate_limited_response,
        resource_url, status_response, verify_deny_origin_envelope, verify_pkce_s256,
        AUTH_SERVER_METADATA, MAX_OAUTH_BODY_BYTES, OAUTH_AUTHORIZE_PATH, OAUTH_REGISTER_PATH,
        OAUTH_REVOKE_PATH, OAUTH_TOKEN_PATH, PROTECTED_RESOURCE_MCP, PROTECTED_RESOURCE_ROOT,
        SUPPORTED_SCOPES,
    },
    registrations::register_client_handler,
    tokens::{self, IssuedOAuthTokens, OAuthRefreshError},
};
use crate::foundation::local_http::read_bounded_body;

pub(in crate::local_gateway) fn router() -> Router<Arc<GatewayHttpState>> {
    Router::new()
        .route(PROTECTED_RESOURCE_ROOT, get(protected_resource_metadata))
        .route(PROTECTED_RESOURCE_MCP, get(protected_resource_metadata))
        .route(AUTH_SERVER_METADATA, get(authorization_server_metadata))
        .route(OAUTH_REGISTER_PATH, post(register_client_handler))
        .route(OAUTH_TOKEN_PATH, post(token_exchange))
        .route(OAUTH_REVOKE_PATH, post(revoke_token))
}

async fn protected_resource_metadata(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    if let Err(status) = verify_deny_origin_envelope(&state, &request) {
        return status_response(status);
    }
    json_no_store(
        StatusCode::OK,
        json!({
            "resource": resource_url(&state),
            "authorization_servers": [issuer_url(&state)],
            "bearer_methods_supported": ["header"],
            "scopes_supported": SUPPORTED_SCOPES,
        }),
    )
}

async fn authorization_server_metadata(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    if let Err(status) = verify_deny_origin_envelope(&state, &request) {
        return status_response(status);
    }
    let issuer = issuer_url(&state);
    json_no_store(
        StatusCode::OK,
        json!({
            "issuer": issuer,
            "authorization_endpoint": format!("{issuer}{OAUTH_AUTHORIZE_PATH}"),
            "token_endpoint": format!("{issuer}{OAUTH_TOKEN_PATH}"),
            "registration_endpoint": format!("{issuer}{OAUTH_REGISTER_PATH}"),
            "revocation_endpoint": format!("{issuer}{OAUTH_REVOKE_PATH}"),
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code", "refresh_token"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["none"],
            "revocation_endpoint_auth_methods_supported": ["none"],
            "scopes_supported": SUPPORTED_SCOPES,
        }),
    )
}

async fn token_exchange(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    if let Err(status) = verify_deny_origin_envelope(&state, &request) {
        return status_response(status);
    }
    if let Err(retry_after) = state.oauth_token_limiter.check("oauth_token") {
        return rate_limited_response(retry_after);
    }
    let form = match parse_form_body(request).await {
        Ok(form) => form,
        Err(status) => return oauth_error(status, "invalid_request", "Invalid request body"),
    };
    match form.get("grant_type").map(String::as_str) {
        Some("authorization_code") => handle_authorization_code_grant(&state, &form).await,
        Some("refresh_token") => handle_refresh_token_grant(&state, &form).await,
        Some(_) => oauth_error(
            StatusCode::BAD_REQUEST,
            "unsupported_grant_type",
            "Unsupported grant_type",
        ),
        None => oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_request",
            "Missing grant_type",
        ),
    }
}

async fn handle_authorization_code_grant(
    state: &GatewayHttpState,
    form: &HashMap<String, String>,
) -> Response {
    let (Some(code), Some(client_id), Some(redirect_uri), Some(code_verifier)) = (
        form.get("code"),
        form.get("client_id"),
        form.get("redirect_uri"),
        form.get("code_verifier"),
    ) else {
        return oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_request",
            "Missing required authorization_code parameters",
        );
    };
    let Ok(now) = crate::foundation::clock::unix_time_millis() else {
        return clock_error();
    };
    let Some(consumed) = state.oauth_flow.consume_auth_code(code, now) else {
        return oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_grant",
            "Invalid or expired authorization code",
        );
    };
    let canonical_resource = resource_url(state);
    let presented_resource = form.get("resource").map(String::as_str);
    if presented_resource.is_some_and(|presented| presented != canonical_resource)
        || consumed
            .resource
            .as_deref()
            .is_some_and(|bound| presented_resource != Some(bound))
    {
        return oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_grant",
            "Resource mismatch",
        );
    }
    if consumed.oauth_client_id != *client_id
        || consumed.redirect_uri != *redirect_uri
        || !verify_pkce_s256(code_verifier, &consumed.code_challenge)
    {
        return oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_grant",
            "Authorization code verification failed",
        );
    }
    let issued = match tokens::exchange_authorization_code(&state.pool, consumed, now).await {
        Ok(issued) => issued,
        Err(error) => {
            log::warn!("local_gateway oauth code exchange failed: {error}");
            return oauth_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "server_error",
                "Failed to issue tokens",
            );
        }
    };
    state.mcp_pool.evict(&issued.gateway_client_id);
    record_token_audit(
        state,
        &issued.gateway_client_id,
        &issued.client_name,
        GatewayAuditOutcome::Ok,
        "authorization_code",
    )
    .await;
    emit_gateway_change(
        state.app.as_ref(),
        LocalGatewayChangeKind::Clients,
        Some(issued.client_name.clone()),
    );
    token_success_response(issued)
}

async fn handle_refresh_token_grant(
    state: &GatewayHttpState,
    form: &HashMap<String, String>,
) -> Response {
    let Some(refresh_token) = form.get("refresh_token") else {
        return oauth_error(
            StatusCode::BAD_REQUEST,
            "invalid_request",
            "Missing refresh_token",
        );
    };
    if let Some(presented_resource) = form.get("resource") {
        if presented_resource != &resource_url(state) {
            return oauth_error(
                StatusCode::BAD_REQUEST,
                "invalid_grant",
                "Resource mismatch",
            );
        }
    }
    let Ok(now) = crate::foundation::clock::unix_time_millis() else {
        return clock_error();
    };
    let client_id = form.get("client_id").map(String::as_str);
    match tokens::rotate_refresh_token(&state.pool, refresh_token, client_id, now).await {
        Ok(issued) => {
            record_token_audit(
                state,
                &issued.gateway_client_id,
                &issued.client_name,
                GatewayAuditOutcome::Ok,
                "refresh_token",
            )
            .await;
            token_success_response(issued)
        }
        Err(OAuthRefreshError::ReuseDetected {
            gateway_client_id,
            client_name,
        }) => {
            state.mcp_pool.evict(&gateway_client_id);
            record_token_audit(
                state,
                &gateway_client_id,
                &client_name,
                GatewayAuditOutcome::Denied,
                "oauth-refresh-token-reuse-detected",
            )
            .await;
            oauth_error(
                StatusCode::BAD_REQUEST,
                "invalid_grant",
                "Refresh token has already been used",
            )
        }
        Err(OAuthRefreshError::InvalidGrant(reason)) => {
            oauth_error(StatusCode::BAD_REQUEST, "invalid_grant", reason)
        }
        Err(OAuthRefreshError::Internal(error)) => {
            log::warn!("local_gateway oauth refresh failed: {error}");
            oauth_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "server_error",
                "Failed to refresh token",
            )
        }
    }
}

async fn revoke_token(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Response {
    if let Err(status) = verify_deny_origin_envelope(&state, &request) {
        return status_response(status);
    }
    let form = match parse_form_body(request).await {
        Ok(form) => form,
        Err(status) => return oauth_error(status, "invalid_request", "Invalid request body"),
    };
    if let Some(token) = form.get("token") {
        let Ok(now) = crate::foundation::clock::unix_time_millis() else {
            return clock_error();
        };
        let client_id = form.get("client_id").map(String::as_str);
        match tokens::revoke_token(&state.pool, token, client_id, now).await {
            Ok(Some(gateway_client_id)) => {
                state.mcp_pool.evict(&gateway_client_id);
                record_token_audit(
                    &state,
                    &gateway_client_id,
                    client_id.unwrap_or("oauth-client"),
                    GatewayAuditOutcome::Ok,
                    "revoked",
                )
                .await;
            }
            Ok(None) => {}
            Err(error) => {
                log::warn!("local_gateway oauth revoke failed: {error}");
                return oauth_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "server_error",
                    "Failed to revoke token",
                );
            }
        }
    }
    let mut response = status_response(StatusCode::OK);
    apply_no_store_headers(&mut response);
    response
}

async fn parse_form_body(request: Request<Body>) -> Result<HashMap<String, String>, StatusCode> {
    let bytes = read_bounded_body(request, MAX_OAUTH_BODY_BYTES).await?;
    Ok(url::form_urlencoded::parse(&bytes)
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect())
}

fn clock_error() -> Response {
    oauth_error(
        StatusCode::INTERNAL_SERVER_ERROR,
        "server_error",
        "System clock unavailable",
    )
}

async fn record_token_audit(
    state: &GatewayHttpState,
    client_id: &str,
    client_name: &str,
    outcome: GatewayAuditOutcome,
    summary: &str,
) {
    audit::record_audit(
        &state.pool,
        state.app.as_ref(),
        AuditEvent {
            client_id: Some(client_id),
            client_name,
            surface: GatewayClientSurface::ExternalMcp,
            operation: GatewayAuditOperation::OAuthToken,
            space_id: None,
            outcome,
            summary: Some(summary),
        },
    )
    .await;
}

fn token_success_response(issued: IssuedOAuthTokens) -> Response {
    json_no_store(
        StatusCode::OK,
        json!({
            "access_token": issued.access_token,
            "token_type": "Bearer",
            "expires_in": issued.expires_in,
            "refresh_token": issued.refresh_token,
            "scope": issued.scope,
        }),
    )
}
