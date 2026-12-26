//! Alibaba Cloud Model Studio / Qianwen AI native multimodal image generation adapter
//! (`POST {origin}/api/v1/services/aigc/multimodal-generation/generation`).

use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{
        GeneratedImage, ImageAspectRatio, ImageGenerationCapability, ImageGenerationInput,
        MediaForm,
    },
    transport::{http_client, response, validate_endpoint, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

pub struct DashscopeImageAdapter;

#[derive(Deserialize)]
struct DashscopeImageResponse {
    output: Option<DashscopeImageOutput>,
}

#[derive(Deserialize)]
struct DashscopeImageOutput {
    #[serde(default)]
    choices: Vec<DashscopeImageChoice>,
}

#[derive(Deserialize)]
struct DashscopeImageChoice {
    message: Option<DashscopeImageMessage>,
}

#[derive(Deserialize)]
struct DashscopeImageMessage {
    #[serde(default)]
    content: Vec<DashscopeImagePart>,
}

#[derive(Deserialize)]
struct DashscopeImagePart {
    image: Option<String>,
}

impl ImageGenerationCapability for DashscopeImageAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        _cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let parsed = validate_endpoint(&ctx.endpoint)?;
            let origin = parsed.origin().ascii_serialization();
            let url = format!("{origin}/api/v1/services/aigc/multimodal-generation/generation");
            let body = build_payload(&ctx.model, req);

            let reply = http_client()
                .post(url)
                .bearer_auth(api_key)
                .json(&body)
                .send()
                .await
                .map_err(response::provider_error)?;
            if !reply.status().is_success() {
                return Err(AppError::new(
                    AppErrorCode::ProviderRequestFailed,
                    response::read_text(reply).await?,
                ));
            }
            let parsed: DashscopeImageResponse =
                response::read_json(reply, response::MAX_IMAGE_JSON_BYTES).await?;
            let location = extract_image_location(parsed).ok_or_else(|| {
                AppError::new(
                    AppErrorCode::EmptyResponse,
                    "DashScope multimodal image response returned no image",
                )
            })?;
            let bytes = if let Some((_, encoded)) = location.split_once(";base64,") {
                response::decode_image(encoded)?
            } else {
                response::download_image(&location).await?
            };

            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt: None,
            })
        })
    }
}

pub(crate) fn build_payload(model: &str, req: &ImageGenerationInput) -> Value {
    let mut content = vec![json!({ "text": req.prompt })];
    for reference in &req.references {
        content.push(json!({ "image": reference.as_location() }));
    }
    json!({
        "model": model,
        "input": {
            "messages": [{ "role": "user", "content": content }]
        },
        "parameters": {
            "size": dashscope_image_size(req.aspect_ratio),
            "n": 1,
            "prompt_extend": true,
        }
    })
}

fn dashscope_image_size(aspect_ratio: Option<ImageAspectRatio>) -> &'static str {
    match aspect_ratio {
        Some(ImageAspectRatio::Landscape) => "1536*1024",
        Some(ImageAspectRatio::Portrait) => "1024*1536",
        Some(ImageAspectRatio::Standard) => "1344*1008",
        Some(ImageAspectRatio::ClassicPortrait) => "1008*1344",
        Some(ImageAspectRatio::Widescreen) => "1536*864",
        Some(ImageAspectRatio::Vertical) => "864*1536",
        Some(ImageAspectRatio::Ultrawide) => "1792*768",
        Some(ImageAspectRatio::Square) | None => "1024*1024",
    }
}

fn extract_image_location(parsed: DashscopeImageResponse) -> Option<String> {
    parsed
        .output?
        .choices
        .into_iter()
        .filter_map(|choice| choice.message)
        .flat_map(|msg| msg.content)
        .filter_map(|part| part.image)
        .find(|url| !url.trim().is_empty())
}
