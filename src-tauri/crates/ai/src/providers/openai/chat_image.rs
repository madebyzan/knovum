//! Standard OpenAI Chat Completions multimodal image-generation adapter
//! (`POST {endpoint}/chat/completions` with `modalities: ["image", "text"]`), used by
//! OpenRouter, LiteLLM, and OpenAI-compatible multimodal gateways.

use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{GeneratedImage, ImageGenerationCapability, ImageGenerationInput, MediaForm},
    transport::{http_client, media_base64, media_url, response, SecurityContext},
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
                .map_err(response::provider_error)?;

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
    let mut image_config = serde_json::Map::new();
    if let Some(ratio) = req.aspect_ratio {
        image_config.insert("aspect_ratio".to_owned(), json!(ratio.as_str()));
    }
    if let Some(resolution) = req.resolution.as_deref() {
        image_config.insert("image_size".to_owned(), json!(resolution));
    }
    if !image_config.is_empty() {
        payload["image_config"] = Value::Object(image_config);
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
