use tokio_util::sync::CancellationToken;

use crate::{
    contracts::VideoGenerationCapability,
    transport::{media_base64, media_url, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

const MAX_VIDEO_BYTES: usize = 512 * 1024 * 1024;

pub(super) async fn materialize(
    adapter: &dyn VideoGenerationCapability,
    ctx: &SecurityContext,
    source: &str,
    cancellation: &CancellationToken,
) -> AppResult<Vec<u8>> {
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("Video download cancelled"));
    }
    if let Some(encoded) = media_base64::extract_data_uri_base64(source) {
        return media_base64::decode_base64(encoded, MAX_VIDEO_BYTES);
    }
    let parsed_url = reqwest::Url::parse(source)
        .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))?;
    let headers = adapter.result_download_headers(ctx, &parsed_url)?;
    tokio::select! {
        biased;
        _ = cancellation.cancelled() => Err(AppError::cancelled("Video download cancelled")),
        bytes = media_url::download_bytes(source, headers, MAX_VIDEO_BYTES) => bytes,
    }
}

#[cfg(test)]
#[path = "tests/output.rs"]
mod tests;
