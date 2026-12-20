//! The OpenAI-family image API: one synchronous `/images/generations` call, in
//! the shape each vendor connected through it documents.
//!
//! The shared layer has already checked the mode, the frame and every picture's
//! size against the model's catalogued spec, and already delivered the pictures
//! in a form an adapter declared, so this module only names fields and reads the
//! reply back.

use futures::future::BoxFuture;
use serde::Deserialize;
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{
        GeneratedImage, ImageGenerationCapability, ImageGenerationInput, ImageInputMode, MediaForm,
        ProviderKind,
    },
    providers::image_references::{self, ReferenceApi},
    transport::{endpoint_with_suffix, http_client, response, SecurityContext},
};
use knovum_foundation_core::app_error::{AppError, AppResult};

pub mod request;

pub struct OpenAiImageAdapter;

#[derive(Deserialize)]
struct ImageResponse {
    #[serde(default)]
    data: Vec<GeneratedImageSource>,
    #[serde(default)]
    images: Vec<GeneratedImageSource>,
}

#[derive(Deserialize)]
struct GeneratedImageSource {
    url: Option<String>,
    b64_json: Option<String>,
    revised_prompt: Option<String>,
}

impl ImageGenerationCapability for OpenAiImageAdapter {
    /// Grok, Doubao and SiliconFlow read a reference as an https URL or a
    /// `data:` URI, so a configured object storage keeps the body short.
    ///
    /// OpenAI proper, which shares this adapter, is not one of them: its Images
    /// API takes a picture only as multipart bytes, never as a URL, and Knovum
    /// does not send multipart - a decision the catalog states by listing every
    /// OpenAI model as prompt-only, and which `ReferenceApi::for_provider`
    /// repeats at the request itself. The list here is what the other vendors of
    /// this adapter need, not a claim that OpenAI reads a URL.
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
            // An edit is the same prompt with a picture attached, and where that
            // picture's field lives is each vendor's own naming. A provider on
            // this adapter without such a shape has none to be sent to.
            if !req.references.is_empty() {
                let api = ProviderKind::parse(&ctx.provider)
                    .and_then(ReferenceApi::for_provider)
                    .ok_or_else(|| {
                        AppError::capability_not_supported(
                            &ctx.model,
                            ImageInputMode::of(req.references.len()).label(),
                        )
                    })?;
                let bytes = image_references::generate_from_reference(
                    api,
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

            let api_key = ctx.require_api_key()?;
            let body = request::generation_payload(&ctx.provider, &ctx.model, req)?;
            let url = format!(
                "{}/images/generations",
                image_endpoint(&ctx.provider, &ctx.endpoint)
            );
            let response = http_client()
                .post(url)
                .bearer_auth(api_key)
                .json(&body)
                .send()
                .await
                .map_err(|error| {
                    AppError::new(
                        knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
                        error.to_string(),
                    )
                })?;
            if !response.status().is_success() {
                return Err(AppError::new(
                    knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
                    response::read_text(response).await?,
                ));
            }

            let body: ImageResponse =
                response::read_json(response, response::MAX_IMAGE_JSON_BYTES).await?;
            let item = body
                .data
                .into_iter()
                .chain(body.images)
                .next()
                .ok_or_else(|| {
                    AppError::new(
                        knovum_foundation_core::app_error::AppErrorCode::EmptyResponse,
                        "AI image provider returned no image",
                    )
                })?;
            // GPT image models always answer base64; the vendors that answer a
            // URL are fetched before the short-lived link expires.
            let bytes = match (item.b64_json, item.url) {
                (Some(encoded), _) => response::decode_image(&encoded)?,
                (None, Some(image_url)) => response::download_image(&image_url).await?,
                (None, None) => {
                    return Err(AppError::new(
                        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
                        "Image response contained neither b64_json nor url",
                    ));
                }
            };

            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt: item.revised_prompt,
            })
        })
    }
}

fn image_endpoint(provider: &str, raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    match provider {
        "zhipu" => endpoint_with_suffix(trimmed, "/api/paas/v4"),
        "doubao" => endpoint_with_suffix(trimmed, "/api/v3"),
        _ => {
            if has_version_segment(trimmed) {
                trimmed.to_string()
            } else {
                format!("{trimmed}/v1")
            }
        }
    }
}

/// Bases such as Baidu's `/v2` already carry their API version; appending `/v1`
/// there would address a nonexistent endpoint.
fn has_version_segment(base: &str) -> bool {
    match base.rsplit_once('/') {
        Some((_, last)) => {
            last.len() > 1 && last.starts_with('v') && last[1..].chars().all(|c| c.is_ascii_digit())
        }
        None => false,
    }
}
