//! Standard OpenAI Images API (`/v1/images/generations`) payload builder.

use serde_json::{json, Value};

use crate::contracts::{base_image_dimensions, scaled_image_dimensions, ImageGenerationInput};
use crate::providers::openai::OpenAiGatewayMode;
use knovum_foundation::app_error::{AppError, AppResult};

pub(crate) fn generation_payload(
    mode: OpenAiGatewayMode,
    model: &str,
    req: &ImageGenerationInput,
) -> AppResult<Value> {
    let aspect_ratio = req.aspect_ratio.ok_or_else(|| {
        AppError::new(
            knovum_foundation::app_error::AppErrorCode::InvalidRequest,
            "A text-to-image request needs an aspect ratio",
        )
    })?;
    let (width, height) = match mode {
        OpenAiGatewayMode::Managed => base_image_dimensions(aspect_ratio),
        OpenAiGatewayMode::Direct => {
            scaled_image_dimensions(aspect_ratio, req.resolution.as_deref(), 8.0)
        }
    };
    let mut payload = json!({
        "model": model,
        "prompt": req.prompt,
        "n": 1,
        "size": format!("{width}x{height}"),
    });
    if mode == OpenAiGatewayMode::Managed {
        if let Some(resolution) = req.resolution.as_deref() {
            payload["resolution"] = json!(resolution);
        }
    }
    if let Some(quality) = req.quality.as_deref() {
        payload["quality"] = json!(quality);
    }
    Ok(payload)
}
