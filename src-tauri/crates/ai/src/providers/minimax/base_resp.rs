//! The `base_resp` half of every MiniMax response.
//!
//! MiniMax reports a refusal as an HTTP 200 whose `base_resp.status_code` is not
//! 0, so a body is only usable once that field has been read; `status_msg` holds
//! the reason the person needs to see.

use serde_json::Value;

use knovum_foundation_core::app_error::AppError;

pub(super) fn rejection(body: &Value, fallback: &str) -> Option<AppError> {
    (body["base_resp"]["status_code"]
        .as_i64()
        .unwrap_or_default()
        != 0)
        .then(|| {
            AppError::new(
                knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
                body["base_resp"]["status_msg"]
                    .as_str()
                    .unwrap_or(fallback)
                    .to_string(),
            )
        })
}

/// A 200 body that holds neither the field a step needs nor a refusal to explain
/// itself.
pub(super) fn unexpected(reason: &str) -> AppError {
    AppError::new(
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
        reason,
    )
}
