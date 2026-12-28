//! Remote HTTP(S) media asset downloading, isolated from inline Base64 decoding.

use reqwest::header::HeaderMap;

use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};
use knovum_outbound_http::public_network::resource_response;

use super::response::{read_bytes, MAX_IMAGE_BYTES};

pub async fn download_bytes(url: &str, headers: HeaderMap, limit: usize) -> AppResult<Vec<u8>> {
    let parsed = reqwest::Url::parse(url)
        .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))?;
    let response = resource_response(parsed, headers)
        .await
        .map_err(|error| AppError::new(AppErrorCode::ProviderRequestFailed, error))?;
    read_bytes(response, limit).await
}

pub async fn download_image(url: &str) -> AppResult<Vec<u8>> {
    download_bytes(url, HeaderMap::new(), MAX_IMAGE_BYTES).await
}
