//! The OpenRouter image route: one synchronous `POST /images`, with or without
//! a picture beside the prompt.
//!
//! Which models read a picture, and how many, is the catalog's answer, and the
//! shared layer has already refused a request it does not allow and delivered the
//! picture in a form this route takes. Nothing here re-checks a limit.

use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use super::endpoint;
use crate::{
    contracts::{GeneratedImage, ImageGenerationCapability, ImageGenerationInput, MediaForm},
    providers::image_references::{self, ReferenceApi},
    transport::{http_client, response, SecurityContext},
};
use knovum_foundation_core::app_error::{AppError, AppResult};

pub struct OpenRouterImageAdapter;

#[derive(Deserialize)]
struct ImageResponse {
    data: Vec<GeneratedImageSource>,
}

#[derive(Deserialize)]
struct GeneratedImageSource {
    b64_json: String,
}

impl ImageGenerationCapability for OpenRouterImageAdapter {
    /// `input_references[].image_url.url` takes an https URL as readily as a
    /// `data:` URI, so a configured object storage keeps the body short.
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            // An edit is the same route with a picture attached, and every
            // OpenAI-family shape for that lives with `image_references`.
            if !req.references.is_empty() {
                let bytes = image_references::generate_from_reference(
                    ReferenceApi::OpenRouter,
                    ctx,
                    &req.references,
                    req.aspect_ratio,
                    &req.prompt,
                    cancellation,
                )
                .await
                .map_err(|error| {
                    AppError::new(
                        knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
                        error,
                    )
                })?;
                return Ok(GeneratedImage {
                    bytes,
                    provider: ctx.provider.clone(),
                    model: ctx.model.clone(),
                    revised_prompt: None,
                });
            }

            let body = text_to_image_payload(&ctx.model, req)?;
            let send = http_client()
                .post(format!("{}/images", endpoint(&ctx.endpoint)))
                .bearer_auth(ctx.require_api_key()?)
                .json(&body)
                .send();
            let generation_response = tokio::select! {
                _ = cancellation.cancelled() => {
                    return Err(AppError::cancelled("Image generation was cancelled"))
                }
                response = send => response
                    .map_err(|error| AppError::new(knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed, error.to_string()))?,
            };
            if !generation_response.status().is_success() {
                return Err(AppError::new(
                    knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
                    response::read_text(generation_response).await?,
                ));
            }
            let body: ImageResponse =
                response::read_json(generation_response, response::MAX_IMAGE_JSON_BYTES).await?;
            let item = body.data.into_iter().next().ok_or_else(|| {
                AppError::new(
                    knovum_foundation_core::app_error::AppErrorCode::EmptyResponse,
                    "AI image provider returned no image",
                )
            })?;

            Ok(GeneratedImage {
                bytes: response::decode_image(&item.b64_json)?,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt: None,
            })
        })
    }
}

/// The prompt-only request. `/images` answers inline base64 unless
/// `response_format` asks for a signed URL, so none is sent: Knovum keeps the
/// bytes either way, and a URL has an expiry the person never asked for.
pub(super) fn text_to_image_payload(model: &str, req: &ImageGenerationInput) -> AppResult<Value> {
    let aspect_ratio = match req.aspect_ratio {
        Some(ratio) => ratio,
        // Words alone decide the picture, so the words have to carry its frame.
        None => {
            return Err(AppError::new(
                knovum_foundation_core::app_error::AppErrorCode::InvalidRequest,
                "A text-to-image request needs an aspect ratio",
            ));
        }
    };
    Ok(json!({
        "model": model,
        "prompt": req.prompt,
        "aspect_ratio": aspect_ratio.as_str(),
    }))
}
