use std::collections::HashMap;

use axum::{
    body::Body,
    http::{header, HeaderValue, Request, StatusCode},
    response::Response,
};
use base64::Engine;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use url::{Host, Url};

use super::super::{
    audit::{self, AuditEvent},
    contracts::{
        GatewayAccessLevel, GatewayAuditOperation, GatewayAuditOutcome, GatewayClientSurface,
    },
    server::GatewayHttpState,
};
use crate::foundation::local_http::{
    bearer_matches, check_origin, read_bounded_body, validate_host, OriginPolicy, OriginVerdict,
    MCP_PATH,
};

pub(in crate::local_gateway) const SCOPE_READ: &str = "knovum:read";
pub(in crate::local_gateway) const SCOPE_CAPTURE: &str = "knovum:capture";
pub(in crate::local_gateway) const SCOPE_WRITE: &str = "knovum:write";
pub(in crate::local_gateway) const SUPPORTED_SCOPES: [&str; 3] =
    [SCOPE_READ, SCOPE_CAPTURE, SCOPE_WRITE];

pub(in crate::local_gateway) const PROTECTED_RESOURCE_ROOT: &str =
    "/.well-known/oauth-protected-resource";
pub(in crate::local_gateway) const PROTECTED_RESOURCE_MCP: &str =
    "/.well-known/oauth-protected-resource/mcp";
pub(in crate::local_gateway) const AUTH_SERVER_METADATA: &str =
    "/.well-known/oauth-authorization-server";
pub(in crate::local_gateway) const AUTH_SERVER_METADATA_MCP: &str =
    "/.well-known/oauth-authorization-server/mcp";
pub(in crate::local_gateway) const OAUTH_REGISTER_PATH: &str = "/oauth/register";
pub(in crate::local_gateway) const OAUTH_TOKEN_PATH: &str = "/oauth/token";
pub(in crate::local_gateway) const OAUTH_REVOKE_PATH: &str = "/oauth/revoke";
pub(in crate::local_gateway) const OAUTH_AUTHORIZE_PATH: &str = "/oauth/authorize";
pub(in crate::local_gateway) const OAUTH_AUTHORIZE_WAIT_PATH: &str = "/oauth/authorize/wait";
pub(in crate::local_gateway) const MAX_OAUTH_BODY_BYTES: usize = 16 * 1024;

pub(in crate::local_gateway) fn issuer_url(state: &GatewayHttpState) -> String {
    format!("http://{}", state.expected_host)
}

pub(in crate::local_gateway) fn resource_url(state: &GatewayHttpState) -> String {
    format!("http://{}{MCP_PATH}", state.expected_host)
}

pub(in crate::local_gateway) fn resource_matches(
    presented: &str,
    state: &GatewayHttpState,
    allow_issuer_root: bool,
) -> bool {
    let trimmed = presented.trim().trim_end_matches('/');
    if trimmed == resource_url(state) {
        return true;
    }
    allow_issuer_root && trimmed == issuer_url(state)
}

pub(in crate::local_gateway) fn protected_resource_metadata_url(
    state: &GatewayHttpState,
) -> String {
    format!("http://{}{PROTECTED_RESOURCE_MCP}", state.expected_host)
}

pub(in crate::local_gateway) fn access_level_to_scope(level: GatewayAccessLevel) -> &'static str {
    match level {
        GatewayAccessLevel::ReadOnly => SCOPE_READ,
        GatewayAccessLevel::Capture => SCOPE_CAPTURE,
        GatewayAccessLevel::ReadWrite => SCOPE_WRITE,
    }
}

pub(in crate::local_gateway) fn suggest_access_level(
    requested_scope: Option<&str>,
    existing: Option<GatewayAccessLevel>,
) -> GatewayAccessLevel {
    if let Some(level) = existing {
        return level;
    }
    let Some(raw) = requested_scope else {
        return GatewayAccessLevel::Capture;
    };
    let mut matched: Option<GatewayAccessLevel> = None;
    for token in raw.split_ascii_whitespace() {
        let level = match token {
            SCOPE_READ => GatewayAccessLevel::ReadOnly,
            SCOPE_CAPTURE => GatewayAccessLevel::Capture,
            SCOPE_WRITE => GatewayAccessLevel::ReadWrite,
            _ => continue,
        };
        match matched {
            None => matched = Some(level),
            Some(prev) if prev == level => {}
            Some(_) => return GatewayAccessLevel::Capture,
        }
    }
    matched.unwrap_or(GatewayAccessLevel::Capture)
}

pub(in crate::local_gateway) fn validate_loopback_redirect_uri(
    raw: &str,
) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    let parsed = Url::parse(trimmed).map_err(|_| "oauth-redirect-uri-invalid")?;
    if parsed.scheme() != "http"
        || parsed.fragment().is_some()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("oauth-redirect-uri-invalid");
    }
    let is_loopback = match parsed.host() {
        Some(Host::Domain(domain)) => domain.eq_ignore_ascii_case("localhost"),
        Some(Host::Ipv4(ip)) => ip.is_loopback(),
        Some(Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    };
    if !is_loopback {
        return Err("oauth-redirect-uri-not-loopback");
    }
    Ok(trimmed.to_owned())
}

pub(in crate::local_gateway) fn redirect_uri_matches_registered(
    presented: &str,
    registered: &[String],
) -> bool {
    if validate_loopback_redirect_uri(presented).is_err() {
        return false;
    }
    let Ok(p) = Url::parse(presented) else {
        return false;
    };
    registered.iter().any(|candidate| {
        let Ok(c) = Url::parse(candidate) else {
            return false;
        };
        p.scheme() == c.scheme()
            && hosts_equal(p.host(), c.host())
            && p.path() == c.path()
            && p.query() == c.query()
    })
}

pub(in crate::local_gateway) fn validate_pkce_challenge(challenge: &str) -> bool {
    (43..=128).contains(&challenge.len())
        && challenge
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

pub(in crate::local_gateway) fn verify_pkce_s256(verifier: &str, expected_challenge: &str) -> bool {
    let valid_verifier = (43..=128).contains(&verifier.len())
        && verifier
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~'));
    if !valid_verifier {
        return false;
    }
    let digest = Sha256::digest(verifier.as_bytes());
    let computed = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(digest);
    bearer_matches(expected_challenge, &computed)
}

pub(in crate::local_gateway) fn build_redirect_url(
    redirect_uri: &str,
    params: &[(&str, &str)],
    state: Option<&str>,
) -> Result<String, &'static str> {
    let mut url = Url::parse(redirect_uri).map_err(|_| "oauth-redirect-uri-invalid")?;
    {
        let mut query = url.query_pairs_mut();
        for (key, value) in params {
            query.append_pair(key, value);
        }
        if let Some(state_value) = state {
            query.append_pair("state", state_value);
        }
    }
    Ok(url.into())
}

pub(in crate::local_gateway) fn verify_deny_origin_envelope(
    state: &GatewayHttpState,
    request: &Request<Body>,
) -> Result<(), StatusCode> {
    if matches!(
        check_origin(request, &OriginPolicy::DenyAll),
        OriginVerdict::Rejected
    ) || !validate_host(request, &state.expected_host)
    {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(())
}

pub(in crate::local_gateway) fn status_response(status: StatusCode) -> Response {
    let mut response = Response::new(Body::empty());
    *response.status_mut() = status;
    response
}

pub(in crate::local_gateway) fn oauth_error(
    status: StatusCode,
    code: &str,
    description: &str,
) -> Response {
    json_no_store(
        status,
        json!({ "error": code, "error_description": description }),
    )
}

pub(in crate::local_gateway) fn json_no_store(status: StatusCode, body: Value) -> Response {
    let bytes = serde_json::to_vec(&body).unwrap_or_else(|_| b"{}".to_vec());
    let mut response = Response::new(Body::from(bytes));
    *response.status_mut() = status;
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    apply_no_store_headers(&mut response);
    response
}

pub(in crate::local_gateway) fn rate_limited_response(retry_after: u64) -> Response {
    let mut response = oauth_error(
        StatusCode::TOO_MANY_REQUESTS,
        "temporarily_unavailable",
        "Too many requests",
    );
    if let Ok(value) = HeaderValue::from_str(&retry_after.to_string()) {
        response.headers_mut().insert(header::RETRY_AFTER, value);
    }
    response
}

pub(in crate::local_gateway) fn apply_no_store_headers(response: &mut Response) {
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
        .headers_mut()
        .insert(header::PRAGMA, HeaderValue::from_static("no-cache"));
}

pub(in crate::local_gateway) async fn parse_token_request_params(
    request: Request<Body>,
) -> Result<HashMap<String, String>, StatusCode> {
    let is_json = request
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|ct| ct.to_ascii_lowercase().starts_with("application/json"));
    let bytes = read_bounded_body(request, MAX_OAUTH_BODY_BYTES).await?;
    if is_json {
        let parsed: Value = serde_json::from_slice(&bytes).map_err(|_| StatusCode::BAD_REQUEST)?;
        let object = parsed.as_object().ok_or(StatusCode::BAD_REQUEST)?;
        return Ok(object
            .iter()
            .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_owned())))
            .collect());
    }
    Ok(url::form_urlencoded::parse(&bytes)
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect())
}

pub(in crate::local_gateway) fn extract_basic_client_id(request: &Request<Body>) -> Option<String> {
    let raw = request
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())?;
    let (scheme, encoded) = raw.split_once(' ')?;
    if !scheme.eq_ignore_ascii_case("basic") {
        return None;
    }
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(encoded.trim())
        .ok()?;
    let text = String::from_utf8(decoded).ok()?;
    let (user, _) = text.split_once(':')?;
    let client_id = user.trim();
    (!client_id.is_empty()).then(|| client_id.to_owned())
}

pub(in crate::local_gateway) fn clock_error() -> Response {
    oauth_error(
        StatusCode::INTERNAL_SERVER_ERROR,
        "server_error",
        "System clock unavailable",
    )
}

pub(in crate::local_gateway) async fn record_token_audit(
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

fn hosts_equal(a: Option<Host<&str>>, b: Option<Host<&str>>) -> bool {
    match (a, b) {
        (Some(Host::Domain(x)), Some(Host::Domain(y))) => x.eq_ignore_ascii_case(y),
        (Some(Host::Ipv4(x)), Some(Host::Ipv4(y))) => x == y,
        (Some(Host::Ipv6(x)), Some(Host::Ipv6(y))) => x == y,
        _ => false,
    }
}
