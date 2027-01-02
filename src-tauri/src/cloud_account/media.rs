use std::time::Duration;

use knovum_foundation::cloud;
use reqwest::header::CONTENT_TYPE;
use serde::Deserialize;

use crate::foundation::app_error::{AppError, AppErrorCode, AppResult};

use super::client::{map_http_error, read_bounded_bytes, validate_cloud_url};

const MAX_TEMP_MEDIA_BYTES: usize = 20 * 1024 * 1024;
const UPLOAD_TIMEOUT: Duration = Duration::from_secs(60);
const ALLOWED_TEMP_MEDIA_TYPES: &[&str] = &[
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "video/mp4",
    "video/webm",
];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TempMediaUploadResponse {
    url: String,
}

pub(super) fn validate_temp_media_input(
    byte_len: usize,
    media_type: &str,
) -> AppResult<&'static str> {
    if byte_len == 0 || byte_len > MAX_TEMP_MEDIA_BYTES {
        return Err(AppError::invalid(
            "Knovum Cloud temporary media uploads must be between 1 byte and 20 MiB.",
        ));
    }
    let parsed = media_type.parse::<mime::Mime>().map_err(|_| {
        AppError::invalid(format!(
            "Unsupported Knovum Cloud temporary media type: {}",
            media_type.trim()
        ))
    })?;
    let essence = parsed.essence_str();
    ALLOWED_TEMP_MEDIA_TYPES
        .iter()
        .copied()
        .find(|allowed| *allowed == essence)
        .ok_or_else(|| {
            AppError::invalid(format!(
                "Unsupported Knovum Cloud temporary media type: {essence}"
            ))
        })
}

pub(super) async fn upload_temp_media(
    token: &str,
    bytes: Vec<u8>,
    media_type: &str,
) -> AppResult<String> {
    let normalized_media_type = validate_temp_media_input(bytes.len(), media_type)?;
    let (client, url) = validate_cloud_url(&cloud::api_endpoint("/v1/media/temp"))?;
    let response = client
        .post(url)
        .bearer_auth(token)
        .header(CONTENT_TYPE, normalized_media_type)
        .timeout(UPLOAD_TIMEOUT)
        .body(bytes)
        .send()
        .await
        .map_err(|error| {
            AppError::new(
                AppErrorCode::ProviderRequestFailed,
                format!(
                    "Could not upload media to Knovum Cloud: {}",
                    error.without_url()
                ),
            )
        })?;
    let status = response.status();
    let body = read_bounded_bytes(response).await?;
    if !status.is_success() {
        return Err(map_http_error(status.as_u16(), &body));
    }
    let parsed: TempMediaUploadResponse = serde_json::from_slice(&body)
        .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))?;
    Ok(parsed.url)
}
