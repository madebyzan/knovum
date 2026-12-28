use serde::de::DeserializeOwned;

use knovum_foundation::app_error::{AppError, AppResult};

pub const MAX_IMAGE_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_IMAGE_JSON_BYTES: usize = 96 * 1024 * 1024;
pub const MAX_CONTROL_JSON_BYTES: usize = 1024 * 1024;

pub async fn read_bytes(mut response: reqwest::Response, limit: usize) -> AppResult<Vec<u8>> {
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return Err(limit_error());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(provider_error)? {
        if bytes.len().saturating_add(chunk.len()) > limit {
            return Err(limit_error());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

pub async fn read_json<T: DeserializeOwned>(
    response: reqwest::Response,
    limit: usize,
) -> AppResult<T> {
    let bytes = read_bytes(response, limit).await?;
    serde_json::from_slice(&bytes).map_err(|error| {
        AppError::new(
            knovum_foundation::app_error::AppErrorCode::InvalidResponse,
            error.to_string(),
        )
    })
}

/// The single `provider_request_failed` envelope for a transport failure. A `reqwest::Error`
/// renders the whole request URL into its message, and the path and query are where a file id,
/// a resumable session id or a signature token live, so only the origin survives: enough to
/// attribute the failure to an endpoint without carrying that tail into the Renderer or the log.
pub fn provider_error(error: reqwest::Error) -> AppError {
    let endpoint = error.url().map(|url| url.origin().ascii_serialization());
    provider_failure(match endpoint {
        Some(origin) => format!("{} ({origin})", error.without_url()),
        None => error.without_url().to_string(),
    })
}

/// The same envelope for a provider failure that is not a `reqwest::Error`. `genai::Error` embeds
/// the transport message and exposes no redaction hook, so its own rendering is all that remains.
pub fn provider_failure(error: impl std::fmt::Display) -> AppError {
    AppError::new(
        knovum_foundation::app_error::AppErrorCode::ProviderRequestFailed,
        error.to_string(),
    )
}

pub(super) fn limit_error() -> AppError {
    AppError::new(
        knovum_foundation::app_error::AppErrorCode::InvalidResponse,
        "Provider response exceeded its resource limit",
    )
}

pub async fn read_text(response: reqwest::Response) -> AppResult<String> {
    let bytes = read_bytes(response, MAX_CONTROL_JSON_BYTES).await?;
    String::from_utf8(bytes).map_err(|error| {
        AppError::new(
            knovum_foundation::app_error::AppErrorCode::InvalidResponse,
            error.to_string(),
        )
    })
}

#[cfg(test)]
mod tests;
