pub(crate) mod origin;
pub(crate) mod rate_limit;
pub(crate) mod streamed_body;

use std::sync::LazyLock;

use axum::{
    body::{to_bytes, Body},
    extract::State,
    http::{header, HeaderMap, Request, StatusCode},
    middleware::{self, Next},
    response::Response,
    Router,
};
use ring::{
    hmac,
    rand::{SecureRandom, SystemRandom},
};
use rmcp::{
    transport::streamable_http_server::{
        session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
    },
    ServerHandler,
};
use tokio_util::sync::CancellationToken;

pub(crate) use origin::{
    apply_cors_headers, check_origin, preflight_response, OriginPolicy, OriginVerdict,
};
pub(crate) use rate_limit::{RateLimitConfig, RateLimiter};
pub(crate) use streamed_body::{stream_body_to_temp_file, StreamedBodyFile};

pub(crate) const LOOPBACK_HOST: &str = "127.0.0.1";
pub(crate) const MCP_PATH: &str = "/mcp";
pub(crate) const DEFAULT_MAX_BODY_BYTES: usize = 8 * 1024 * 1024;

#[derive(Clone)]
struct StaticTokenGuard {
    expected_host: String,
    token: String,
}

fn comparison_key() -> &'static hmac::Key {
    static KEY: LazyLock<hmac::Key> = LazyLock::new(|| {
        let mut bytes = [0u8; 32];
        let rng = SystemRandom::new();
        if rng.fill(&mut bytes).is_err() {
            bytes[..16].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
            bytes[16..].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
        }
        hmac::Key::new(hmac::HMAC_SHA256, &bytes)
    });
    &KEY
}

/// Constant-time credential comparison using HMAC-SHA256 (`ring::hmac::verify`).
pub(crate) fn bearer_matches(expected: &str, presented: &str) -> bool {
    let key = comparison_key();
    let tag = hmac::sign(key, expected.as_bytes());
    hmac::verify(key, presented.as_bytes(), tag.as_ref()).is_ok()
}

pub(crate) fn extract_bearer(request: &Request<Body>) -> Option<&str> {
    let raw = request
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())?;
    let (scheme, rest) = raw.split_once(' ')?;
    if !scheme.eq_ignore_ascii_case("bearer") {
        return None;
    }
    let token = rest.trim();
    (!token.is_empty()).then_some(token)
}

pub(crate) fn validate_host(request: &Request<Body>, expected_host: &str) -> bool {
    request
        .headers()
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|host| host == expected_host)
}

pub(crate) async fn read_bounded_body(
    request: Request<Body>,
    max_bytes: usize,
) -> Result<axum::body::Bytes, StatusCode> {
    let (parts, body) = request.into_parts();
    read_bounded_body_parts(&parts.headers, body, max_bytes).await
}

pub(crate) async fn read_bounded_body_parts(
    headers: &HeaderMap,
    body: Body,
    max_bytes: usize,
) -> Result<axum::body::Bytes, StatusCode> {
    if let Some(length) = headers
        .get(header::CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<usize>().ok())
    {
        if length > max_bytes {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
    }
    to_bytes(body, max_bytes)
        .await
        .map_err(|_| StatusCode::PAYLOAD_TOO_LARGE)
}

async fn enforce_body_limit(
    request: Request<Body>,
    max_bytes: usize,
) -> Result<Request<Body>, StatusCode> {
    if let Some(length) = request
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<usize>().ok())
    {
        if length > max_bytes {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
    }
    let (parts, body) = request.into_parts();
    let bytes = to_bytes(body, max_bytes)
        .await
        .map_err(|_| StatusCode::PAYLOAD_TOO_LARGE)?;
    Ok(Request::from_parts(parts, Body::from(bytes)))
}

/// Builds a loopback Streamable HTTP MCP router protected by a single static Bearer token and
/// `OriginPolicy::DenyAll` (used by ephemeral per-session desktop Agent MCP bindings).
pub(crate) fn mcp_router<S, F>(
    port: u16,
    token: String,
    cancellation: CancellationToken,
    service_factory: F,
) -> Router
where
    S: ServerHandler + Send + 'static,
    F: Fn() -> Result<S, std::io::Error> + Send + Sync + 'static,
{
    let mcp_transport: StreamableHttpService<S, LocalSessionManager> = StreamableHttpService::new(
        service_factory,
        Default::default(),
        StreamableHttpServerConfig::default().with_cancellation_token(cancellation),
    );
    let guard = StaticTokenGuard {
        expected_host: format!("{LOOPBACK_HOST}:{port}"),
        token,
    };
    Router::new()
        .nest_service(MCP_PATH, mcp_transport)
        .layer(middleware::from_fn_with_state(guard, static_token_guard))
}

pub(crate) fn mcp_endpoint(port: u16) -> String {
    format!("http://{LOOPBACK_HOST}:{port}{MCP_PATH}")
}

async fn static_token_guard(
    State(guard): State<StaticTokenGuard>,
    request: Request<Body>,
    next: Next,
) -> Result<Response, StatusCode> {
    let bounded = validate_static_token_request(&guard, request).await?;
    Ok(next.run(bounded).await)
}

async fn validate_static_token_request(
    guard: &StaticTokenGuard,
    request: Request<Body>,
) -> Result<Request<Body>, StatusCode> {
    if matches!(
        check_origin(&request, &OriginPolicy::DenyAll),
        OriginVerdict::Rejected
    ) {
        return Err(StatusCode::FORBIDDEN);
    }
    if !validate_host(&request, &guard.expected_host) {
        return Err(StatusCode::FORBIDDEN);
    }
    let authorized =
        extract_bearer(&request).is_some_and(|presented| bearer_matches(&guard.token, presented));
    if !authorized {
        return Err(StatusCode::UNAUTHORIZED);
    }
    enforce_body_limit(request, DEFAULT_MAX_BODY_BYTES).await
}

#[cfg(test)]
mod tests;
