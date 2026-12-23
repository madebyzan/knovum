//! Standard OpenAI Chat Completions multimodal image-generation adapter
//! (`POST {endpoint}/chat/completions` with `modalities: ["image", "text"]`), used by
//! OpenRouter, LiteLLM, and OpenAI-compatible multimodal gateways.

use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{GeneratedImage, ImageGenerationCapability, ImageGenerationInput, MediaForm},
    transport::{http_client, response, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

use super::openai_endpoint;

pub struct OpenAiChatImageAdapter;

#[derive(Deserialize)]
struct ChatImageResponse {
    #[serde(default)]
    choices: Vec<ChatImageChoice>,
}

#[derive(Deserialize)]
struct ChatImageChoice {
    message: Option<ChatImageMessage>,
}

#[derive(Deserialize)]
struct ChatImageMessage {
    #[serde(default)]
    images: Vec<ChatImagePart>,
}

#[derive(Deserialize)]
struct ChatImagePart {
    image_url: Option<ChatImageUrl>,
}

#[derive(Deserialize)]
struct ChatImageUrl {
    url: String,
}

impl ImageGenerationCapability for OpenAiChatImageAdapter {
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
            let endpoint = openai_endpoint(&ctx.endpoint);
            let body = chat_image_payload(&ctx.model, req);
            let http_response = http_client()
                .post(format!("{endpoint}/chat/completions"))
                .bearer_auth(api_key)
                .json(&body)
                .send()
                .await
                .map_err(|error| {
                    AppError::new(AppErrorCode::ProviderRequestFailed, error.to_string())
                })?;

            if !http_response.status().is_success() {
                return Err(AppError::new(
                    AppErrorCode::ProviderRequestFailed,
                    response::read_text(http_response).await?,
                ));
            }

            let parsed: ChatImageResponse =
                response::read_json(http_response, response::MAX_IMAGE_JSON_BYTES).await?;
            let location = extract_image_location(parsed).ok_or_else(|| {
                AppError::new(
                    AppErrorCode::EmptyResponse,
                    "AI chat image provider returned no image",
                )
            })?;
            let bytes = decode_or_download_image(&location).await?;

            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt: None,
            })
        })
    }
}

pub(crate) fn chat_image_payload(model: &str, req: &ImageGenerationInput) -> Value {
    let content = if req.references.is_empty() {
        json!(req.prompt)
    } else {
        let mut parts = vec![json!({ "type": "text", "text": req.prompt })];
        for reference in &req.references {
            parts.push(json!({
                "type": "image_url",
                "image_url": { "url": reference.as_location() },
            }));
        }
        Value::Array(parts)
    };

    let mut payload = json!({
        "model": model,
        "modalities": ["image", "text"],
        "messages": [{ "role": "user", "content": content }],
    });
    if let Some(ratio) = req.aspect_ratio {
        payload["image_config"] = json!({ "aspect_ratio": ratio.as_str() });
    }
    payload
}

fn extract_image_location(parsed: ChatImageResponse) -> Option<String> {
    parsed
        .choices
        .into_iter()
        .filter_map(|choice| choice.message)
        .flat_map(|message| message.images)
        .filter_map(|part| part.image_url.map(|item| item.url))
        .find(|url| !url.trim().is_empty())
}

async fn decode_or_download_image(location: &str) -> AppResult<Vec<u8>> {
    if let Some((_, encoded)) = location.split_once(";base64,") {
        return response::decode_image(encoded);
    }
    response::download_image(location).await
}
