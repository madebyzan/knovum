//! Alibaba Cloud Model Studio / Qianwen AI native multimodal image generation adapter
//! (`POST {origin}/api/v1/services/aigc/multimodal-generation/generation`).

use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{
        scaled_image_dimensions, GeneratedImage, ImageGenerationCapability, ImageGenerationInput,
        MediaForm,
    },
    transport::{
        http_client, media_base64, media_url, response, validate_endpoint, SecurityContext,
    },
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
            let bytes = match media_base64::extract_data_uri_base64(&location) {
                Some(encoded) => media_base64::decode_image(encoded)?,
                None => media_url::download_image(&location).await?,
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
    let mut parameters = json!({
        "n": 1,
        "prompt_extend": true,
    });
    if let Some(ratio) = req.aspect_ratio {
        let (width, height) = scaled_image_dimensions(ratio, req.resolution.as_deref(), 2.0);
        parameters["size"] = json!(format!("{width}*{height}"));
    }
    json!({
        "model": model,
        "input": {
            "messages": [{ "role": "user", "content": content }]
        },
        "parameters": parameters,
    })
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
