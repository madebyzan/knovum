//! Pure Base64 and `data:` URI encoding/decoding for inline media payloads.

use base64::{engine::general_purpose::STANDARD, Engine};

use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

use super::response::{limit_error, MAX_IMAGE_BYTES};

pub fn encode_data_uri(mime_type: &str, bytes: &[u8]) -> String {
    format!("data:{mime_type};base64,{}", STANDARD.encode(bytes))
}

pub fn extract_data_uri_base64(value: &str) -> Option<&str> {
    let trimmed = value.trim();
    if !trimmed.starts_with("data:") {
        return None;
    }
    trimmed.split_once(";base64,").map(|(_, encoded)| encoded)
}

pub fn decode_base64(encoded: &str, limit: usize) -> AppResult<Vec<u8>> {
    if encoded.len() > limit.div_ceil(3).saturating_mul(4) {
        return Err(limit_error());
    }
    let bytes = STANDARD
        .decode(encoded)
        .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))?;
    if bytes.len() > limit {
        return Err(limit_error());
    }
    Ok(bytes)
}

pub fn decode_image(encoded: &str) -> AppResult<Vec<u8>> {
    decode_base64(encoded, MAX_IMAGE_BYTES)
}
