//! Standard OpenAI Images API (`/v1/images/generations`) payload builder.

use serde_json::{json, Value};

use crate::contracts::{ImageAspectRatio, ImageGenerationInput};
use knovum_foundation::app_error::{AppError, AppResult};

pub fn generation_payload(model: &str, req: &ImageGenerationInput) -> AppResult<Value> {
    let aspect_ratio = req.aspect_ratio.ok_or_else(|| {
        AppError::new(
            knovum_foundation::app_error::AppErrorCode::InvalidRequest,
            "A text-to-image request needs an aspect ratio",
        )
    })?;
    let (width, height) = size_for_aspect_ratio(aspect_ratio);
    Ok(json!({
        "model": model,
        "prompt": req.prompt,
        "n": 1,
        "size": format!("{width}x{height}"),
    }))
}

pub fn size_for_aspect_ratio(aspect_ratio: ImageAspectRatio) -> (u32, u32) {
    match aspect_ratio {
        ImageAspectRatio::Square => (1024, 1024),
        ImageAspectRatio::Landscape => (1536, 1024),
        ImageAspectRatio::Portrait => (1024, 1536),
        ImageAspectRatio::Standard => (1344, 1008),
        ImageAspectRatio::ClassicPortrait => (1008, 1344),
        ImageAspectRatio::Widescreen => (1536, 864),
        ImageAspectRatio::Vertical => (864, 1536),
        ImageAspectRatio::Ultrawide => (1792, 768),
    }
}
