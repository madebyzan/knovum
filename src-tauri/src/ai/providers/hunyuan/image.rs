use base64::{engine::general_purpose::STANDARD, Engine};
use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::json;
use tokio_util::sync::CancellationToken;

use super::endpoint;
use crate::ai::{
    contracts::{
        GeneratedImage, ImageGenerationCapability, ImageGenerationInput, ImageModelSpec,
        ImageReferenceSupport,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

/// Hy-Image-3.5-preview on TokenHub: synchronous multimodal image generation
/// with text and up to twenty reference images.
pub struct HunyuanImageAdapter;

#[derive(Deserialize)]
struct ImageResponse {
    choices: Option<Vec<ImageChoice>>,
    error: Option<ApiError>,
}

#[derive(Deserialize)]
struct ImageChoice {
    delta: ImageDelta,
}

#[derive(Deserialize)]
struct ImageDelta {
    image: Option<ImageArtifact>,
}

#[derive(Deserialize)]
struct ImageArtifact {
    url: String,
}

#[derive(Deserialize)]
struct ApiError {
    code: Option<String>,
    message: Option<String>,
}

impl ImageGenerationCapability for HunyuanImageAdapter {
    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let mut content = vec![json!({ "type": "text", "text": req.prompt })];
            for image in req.references() {
                content.push(json!({
                    "type": "image_url",
                    "image_url": {
                        "url": format!(
                            "data:image/png;base64,{}",
                            STANDARD.encode(&image.png)
                        )
                    }
                }));
            }
            let mut body = json!({
                "model": ctx.model,
                "messages": [{ "role": "user", "content": content }],
            });
            if let Some(ratio) = req.aspect_ratio.as_deref() {
                body["size"] = json!(size_for_ratio(ratio));
            }

            let endpoint = endpoint(&ctx.endpoint);
            let send = http_client()
                .post(format!("{endpoint}/wand/hunyuan-image/v35-generation"))
                .bearer_auth(secret)
                .json(&body)
                .send();
            let generated = tokio::select! {
                _ = _cancellation.cancelled() => {
                    return Err(AppError::cancelled("Image generation was cancelled"));
                }
                response = send => response.map_err(response::provider_error)?,
            };
            if !generated.status().is_success() {
                return Err(AppError::new(
                    "provider_request_failed",
                    response::read_text(generated).await?,
                ));
            }
            let parsed: ImageResponse =
                response::read_json(generated, response::MAX_IMAGE_JSON_BYTES).await?;
            if let Some(error) = parsed.error {
                return Err(AppError::new(
                    "provider_request_failed",
                    format!(
                        "{}: {}",
                        error.code.as_deref().unwrap_or("Hunyuan image generation failed"),
                        error.message.as_deref().unwrap_or("unknown provider error")
                    ),
                ));
            }
            let url = parsed
                .choices
                .unwrap_or_default()
                .into_iter()
                .find_map(|choice| choice.delta.image.map(|image| image.url))
                .ok_or_else(|| {
                    AppError::new(
                        "invalid_response",
                        "Hy-Image-3.5 response did not contain a generated image URL",
                    )
                })?;

            let bytes = tokio::select! {
                _ = cancellation.cancelled() => {
                    return Err(AppError::cancelled("Image generation was cancelled"));
                }
                downloaded = response::download_image(&url) => downloaded?,
            };
            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt: None,
            })
        })
    }

    fn model_spec(&self, _provider: &str, model: &str) -> Option<ImageModelSpec> {
        (model == "hy-image-v3.5-preview").then(|| {
            ImageModelSpec::from_reference_support(Some(ImageReferenceSupport {
                max_images: 20,
                max_bytes_per_image: 20 * 1024 * 1024,
            }))
        })
    }

    fn reference_support(&self, _provider: &str, model: &str) -> Option<ImageReferenceSupport> {
        (model == "hy-image-v3.5-preview").then_some(ImageReferenceSupport {
            max_images: 20,
            max_bytes_per_image: 20 * 1024 * 1024,
        })
    }
}

/// Hy-Image-3.5 accepts arbitrary dimensions within its documented pixel budget.
/// Choose exact or near-exact dimensions for the aspect ratios exposed by Knovum.
fn size_for_ratio(ratio: &str) -> &'static str {
    match ratio {
        "3:2" => "1536x1024",
        "2:3" => "1024x1536",
        "16:9" => "1792x1008",
        "9:16" => "1008x1792",
        "4:3" => "1360x1020",
        "3:4" => "1020x1360",
        "21:9" => "1792x768",
        "5:2" => "2048x819",
        _ => "1024x1024",
    }
}

#[cfg(test)]
#[path = "tests/image.rs"]
mod tests;
