//! Standard OpenAI Images API adapter:
//! - Text-to-image via `POST {endpoint}/images/generations` (JSON)
//! - Reference-guided edits via `POST {endpoint}/images/edits` (`multipart/form-data`)

use futures::future::BoxFuture;
use reqwest::multipart::{Form, Part};
use serde::Deserialize;
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{GeneratedImage, ImageGenerationCapability, ImageGenerationInput, MediaForm},
    transport::{http_client, media_base64, media_url, response, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

use super::{openai_endpoint, OpenAiGatewayMode};

pub mod request;

pub struct OpenAiImageAdapter;

#[derive(Deserialize)]
struct ImageResponse {
    #[serde(default)]
    data: Vec<GeneratedImageSource>,
}

#[derive(Deserialize)]
struct GeneratedImageSource {
    url: Option<String>,
    b64_json: Option<String>,
    revised_prompt: Option<String>,
}

impl ImageGenerationCapability for OpenAiImageAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::InlineBase64]
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        _cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let endpoint = openai_endpoint(&ctx.endpoint);
            let mode = OpenAiGatewayMode::for_provider(&ctx.provider);
            let http_response = if req.references.is_empty() {
                let body = request::generation_payload(mode, &ctx.model, req)?;
                http_client()
                    .post(format!("{endpoint}/images/generations"))
                    .bearer_auth(api_key)
                    .json(&body)
                    .send()
                    .await
            } else {
                let form = build_edit_form(mode, &ctx.model, req)?;
                http_client()
                    .post(format!("{endpoint}/images/edits"))
                    .bearer_auth(api_key)
                    .multipart(form)
                    .send()
                    .await
            }
            .map_err(response::provider_error)?;

            if !http_response.status().is_success() {
                return Err(AppError::new(
                    AppErrorCode::ProviderRequestFailed,
                    response::read_text(http_response).await?,
                ));
            }

            let body: ImageResponse =
                response::read_json(http_response, response::MAX_IMAGE_JSON_BYTES).await?;
            let item = body.data.into_iter().next().ok_or_else(|| {
                AppError::new(
                    AppErrorCode::EmptyResponse,
                    "AI image provider returned no image",
                )
            })?;
            let bytes = match (item.b64_json, item.url) {
                (Some(encoded), _) => media_base64::decode_image(&encoded)?,
                (None, Some(image_url)) => media_url::download_image(&image_url).await?,
                (None, None) => {
                    return Err(AppError::new(
                        AppErrorCode::InvalidResponse,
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

fn build_edit_form(
    mode: OpenAiGatewayMode,
    model: &str,
    req: &ImageGenerationInput,
) -> AppResult<Form> {
    let mut form = Form::new()
        .text("model", model.to_owned())
        .text("prompt", req.prompt.clone());
    if let Some(ratio) = req.aspect_ratio {
        let (width, height) = match mode {
            OpenAiGatewayMode::Managed => crate::contracts::base_image_dimensions(ratio),
            OpenAiGatewayMode::Direct => {
                crate::contracts::scaled_image_dimensions(ratio, req.resolution.as_deref(), 8.0)
            }
        };
        form = form.text("size", format!("{width}x{height}"));
    }
    if mode == OpenAiGatewayMode::Managed {
        if let Some(resolution) = req.resolution.as_deref() {
            form = form.text("resolution", resolution.to_owned());
        }
    }
    if let Some(quality) = req.quality.as_deref() {
        form = form.text("quality", quality.to_owned());
    }
    let field_name = if req.references.len() == 1 {
        "image"
    } else {
        "image[]"
    };
    for (index, reference) in req.references.iter().enumerate() {
        let payload = reference.base64_payload().ok_or_else(|| {
            AppError::invalid("OpenAI image edit requires inline base64 PNG references")
        })?;
        let png_bytes = media_base64::decode_image(payload)?;
        let part = Part::bytes(png_bytes)
            .file_name(format!("reference-{index}.png"))
            .mime_str("image/png")
            .map_err(|error| AppError::invalid(error.to_string()))?;
        form = form.part(field_name, part);
    }
    Ok(form)
}
