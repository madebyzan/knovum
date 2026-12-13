pub(crate) mod origin;
pub(crate) mod rate_limit;

use std::{
    path::{Path, PathBuf},
    sync::LazyLock,
};

use axum::{
    body::{to_bytes, Body},
    extract::State,
    http::{header, HeaderMap, Request, StatusCode},
    middleware::{self, Next},
    response::Response,
    Router,
};
use futures::StreamExt;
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
use sha2::{Digest, Sha256};
use tokio::io::{AsyncWriteExt, BufWriter};
use tokio_util::sync::CancellationToken;

pub(crate) use origin::{
    apply_cors_headers, check_origin, preflight_response, OriginPolicy, OriginVerdict,
};
pub(crate) use rate_limit::{RateLimitConfig, RateLimiter};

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

/// RAII wrapper around a streamed temporary file on disk. Automatically removes the temporary
/// file on drop (including early error returns or future cancellation) unless disarmed via
/// `persist_to`.
pub(crate) struct StreamedBodyFile {
    temp_path: Option<PathBuf>,
    pub(crate) sha256: String,
    pub(crate) size: u64,
    pub(crate) head_bytes: Vec<u8>,
}

impl StreamedBodyFile {
    pub(crate) fn path(&self) -> &Path {
        self.temp_path
            .as_deref()
            .expect("StreamedBodyFile path accessed after persist")
    }

    /// Atomically renames the temporary file to `target`, disarming the Drop cleanup on success.
    pub(crate) fn persist_to(mut self, target: &Path) -> std::io::Result<()> {
        let Some(temp) = self.temp_path.as_ref() else {
            return Err(std::io::Error::new(
                std::io::ErrorKind::NotFound,
                "temporary stream file already consumed",
            ));
        };
        std::fs::rename(temp, target)?;
        self.temp_path = None;
        Ok(())
    }
}

impl Drop for StreamedBodyFile {
    fn drop(&mut self) {
        if let Some(path) = self.temp_path.take() {
            let _ = std::fs::remove_file(path);
        }
    }
}

struct TempPathGuard(Option<PathBuf>);

impl Drop for TempPathGuard {
    fn drop(&mut self) {
        if let Some(path) = self.0.take() {
            let _ = std::fs::remove_file(path);
        }
    }
}

/// Streams an HTTP request body directly to a temporary file inside `target_dir` in O(1) memory,
/// computing an incremental SHA-256 digest and capturing up to 8 KiB of leading bytes for format
/// sniffing. Automatically removes the temporary file on error, disconnect, cancellation, or overflow.
pub(crate) async fn stream_body_to_temp_file(
    request: Request<Body>,
    target_dir: &Path,
    max_bytes: u64,
) -> Result<StreamedBodyFile, StatusCode> {
    if let Some(length) = request
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
    {
        if length == 0 {
            return Err(StatusCode::BAD_REQUEST);
        }
        if length > max_bytes {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
    }
    let temp_path = target_dir.join(format!("stream-{}.part", uuid::Uuid::new_v4()));
    let file = tokio::fs::File::create(&temp_path)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let mut guard = TempPathGuard(Some(temp_path));
    let mut writer = BufWriter::with_capacity(256 * 1024, file);
    let mut hasher = Sha256::new();
    let mut head_bytes = Vec::with_capacity(8 * 1024);
    let mut total: u64 = 0;
    let mut stream = request.into_body().into_data_stream();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|_| StatusCode::BAD_REQUEST)?;
        total = total.saturating_add(bytes.len() as u64);
        if total > max_bytes {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
        if head_bytes.len() < 8 * 1024 {
            let take = (8 * 1024 - head_bytes.len()).min(bytes.len());
            head_bytes.extend_from_slice(&bytes[..take]);
        }
        hasher.update(&bytes);
        writer
            .write_all(&bytes)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    }
    if total == 0 {
        return Err(StatusCode::BAD_REQUEST);
    }
    writer
        .flush()
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    drop(writer);

    Ok(StreamedBodyFile {
        temp_path: guard.0.take(),
        sha256: hex::encode(hasher.finalize()),
        size: total,
        head_bytes,
    })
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
