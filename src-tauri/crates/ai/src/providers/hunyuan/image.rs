use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::json;
use tokio_util::sync::CancellationToken;

use super::endpoint;
use crate::{
    contracts::{
        GeneratedImage, ImageAspectRatio, ImageGenerationCapability, ImageGenerationInput,
        MediaForm, MediaReference,
    },
    transport::{http_client, response, SecurityContext},
};
use knovum_foundation_core::app_error::{AppError, AppResult};

/// Hy-Image-3.0 on TokenHub: synchronous text-to-image, optionally seeded with
/// up to three reference images.
pub struct HunyuanImageAdapter;

#[derive(Deserialize)]
struct ImageResponse {
    #[serde(default)]
    data: Vec<ImageItem>,
}

#[derive(Deserialize)]
struct ImageItem {
    url: Option<String>,
    #[serde(default)]
    revised_prompt: Option<String>,
}

impl ImageGenerationCapability for HunyuanImageAdapter {
    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        _cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let (path, body) = build_request(&ctx.model, req)?;
            let endpoint = endpoint(&ctx.endpoint);
            let generated = http_client()
                .post(format!("{endpoint}{path}"))
                .bearer_auth(secret)
                .json(&body)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let parsed: ImageResponse =
                response::read_json(generated, response::MAX_CONTROL_JSON_BYTES).await?;
            let item = parsed.data.into_iter().next().ok_or_else(|| {
                AppError::new(
                    knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
                    "TokenHub returned no image URL",
                )
            })?;
            let url = item.url.ok_or_else(|| {
                AppError::new(
                    knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
                    "TokenHub returned no image URL",
                )
            })?;

            let bytes = response::download_image(&url).await?;
            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt: item.revised_prompt,
            })
        })
    }

    /// TokenHub reads `images[]` as base64 data URIs; it has no upload API and
    /// does not fetch a public URL for this route.
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::InlineBase64]
    }
}

/// Hy-Image-3.5 uses the chat-shaped `v35-generation` endpoint with `messages[]`;
/// earlier v3 models use `v3-generation` with `prompt` and `images[]`.
fn build_request(
    model: &str,
    req: &ImageGenerationInput,
) -> AppResult<(&'static str, serde_json::Value)> {
    if req.references.is_empty() && req.aspect_ratio.is_none() {
        return Err(AppError::new(
            knovum_foundation_core::app_error::AppErrorCode::InvalidRequest,
            "A text-to-image request needs an aspect ratio",
        ));
    }
    if model.starts_with("hy-image-v3.5") {
        let mut content = req
            .references
            .iter()
            .map(|reference| {
                Ok(json!({
                    "type": "image_url",
                    "image_url": { "url": reference_value(reference)? },
                }))
            })
            .collect::<AppResult<Vec<_>>>()?;
        content.push(json!({ "type": "text", "text": req.prompt }));
        let mut body = json!({
            "model": model,
            "messages": [{ "role": "user", "content": content }],
        });
        if let Some(ratio) = req.aspect_ratio {
            body["size"] = json!(size_for_ratio(ratio));
        }
        return Ok(("/wand/hunyuan-image/v35-generation", body));
    }
    let mut body = json!({
        "model": model,
        "prompt": req.prompt,
    });
    if let Some(ratio) = req.aspect_ratio {
        body["size"] = json!(size_for_ratio(ratio));
    }
    if !req.references.is_empty() {
        body["images"] = json!(req
            .references
            .iter()
            .map(reference_value)
            .collect::<AppResult<Vec<_>>>()?);
    }
    Ok(("/wand/hunyuan-image/v3-generation", body))
}

/// `images[]` takes a data URI, and a public URL is passed through unchanged
/// because the field is documented as either.
fn reference_value(reference: &MediaReference) -> AppResult<String> {
    match reference {
        MediaReference::DataUri { uri } => Ok(uri.clone()),
        MediaReference::PublicUrl { url } => Ok(url.clone()),
    }
}

/// The API takes a pixel size instead of a ratio; sides stay within
/// [512, 2048] and the area within 1024x1024 as the API requires.
fn size_for_ratio(ratio: ImageAspectRatio) -> &'static str {
    match ratio {
        ImageAspectRatio::Widescreen => "1280x720",
        ImageAspectRatio::Vertical => "720x1280",
        ImageAspectRatio::Landscape => "1024x768",
        ImageAspectRatio::Portrait => "768x1024",
        ImageAspectRatio::Square => "1024x1024",
    }
}

#[cfg(test)]
#[path = "tests/image.rs"]
mod tests;
