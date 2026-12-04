//! The body of `/v1/images/generations`, in the size field each vendor names.
//!
//! One adapter serves every OpenAI-shaped image API Knovum connects to, and they
//! disagree on how a frame is stated: OpenAI reads a `size` string from its own
//! menu, SiliconFlow reads an `image_size` beside it, Together wants the two
//! numbers apart, and xAI takes an `aspect_ratio` and rejects pixel dimensions.
//! Which models read a picture, and how many, is the catalog's answer, so no
//! count or byte limit is repeated here.

use serde_json::{json, Value};

use crate::ai::contracts::{ImageAspectRatio, ImageGenerationInput};
use crate::foundation::app_error::{AppError, AppResult};

pub(crate) fn generation_payload(
    provider: &str,
    model: &str,
    req: &ImageGenerationInput,
) -> AppResult<Value> {
    let aspect_ratio = match req.aspect_ratio {
        Some(ratio) => ratio,
        // Words alone decide the picture, so the words have to carry its frame.
        None => {
            return Err(AppError::new(
                crate::foundation::app_error::AppErrorCode::InvalidRequest,
                "A text-to-image request needs an aspect ratio",
            ));
        }
    };
    if provider == "grok" {
        // xAI documents `aspect_ratio` and a resolution tier, never a pixel
        // size, and answers inline base64 when the request asks for it.
        return Ok(json!({
            "model": model,
            "prompt": req.prompt,
            "n": 1,
            "aspect_ratio": aspect_ratio.as_str(),
            "response_format": "b64_json",
        }));
    }

    let (width, height) = pixels(provider, aspect_ratio);
    let mut payload = json!({
        "model": model,
        "prompt": req.prompt,
        "n": 1,
        "size": format!("{width}x{height}"),
    });
    if provider == "siliconflow" {
        // The China API requires the same pixel string under `image_size`.
        payload["image_size"] = payload["size"].clone();
    } else if provider == "together" {
        payload["width"] = json!(width);
        payload["height"] = json!(height);
    }
    Ok(payload)
}

/// The pixel pair one frame becomes on each vendor's menu.
pub(crate) fn pixels(provider: &str, aspect_ratio: ImageAspectRatio) -> (u32, u32) {
    match provider {
        // The live OpenAI line publishes 1024x1024, 1536x1024 and 1024x1536, and
        // from `gpt-image-2` on accepts any pair whose edges are multiples of 16
        // within 1:3 to 3:1 - which is how 16:9 and 9:16 are asked for. The
        // `dall-e-*` menu is gone with the models retired on 2026-05-12, and
        // `response_format` with it: every GPT image model answers base64.
        "openai" | "openai-compatible" => match aspect_ratio {
            ImageAspectRatio::Square => (1024, 1024),
            ImageAspectRatio::Landscape => (1536, 1024),
            ImageAspectRatio::Portrait => (1024, 1536),
            ImageAspectRatio::Widescreen => (1536, 864),
            ImageAspectRatio::Vertical => (864, 1536),
        },
        // The rest share one menu, which does not tell a 3:2 frame from a 16:9
        // one: 1344x768 is the landscape pair they have always been served, and
        // 1024x1024 the square every menu has.
        _ => match aspect_ratio {
            ImageAspectRatio::Landscape | ImageAspectRatio::Widescreen => (1344, 768),
            ImageAspectRatio::Portrait | ImageAspectRatio::Vertical => (768, 1344),
            ImageAspectRatio::Square => (1024, 1024),
        },
    }
}
