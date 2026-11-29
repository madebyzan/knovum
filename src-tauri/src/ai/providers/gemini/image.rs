use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{
        GeneratedImage, ImageGenerationCapability, ImageGenerationInput, ImageModelSpec,
        ImageReference, ImageReferenceSupport,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct GeminiImageAdapter;

#[derive(Deserialize)]
pub(super) struct GeminiResponse {
    candidates: Vec<Candidate>,
}

impl GeminiResponse {
    fn encoded_image(self) -> Option<String> {
        self.candidates
            .into_iter()
            .flat_map(|candidate| candidate.content.parts)
            .find_map(|part| part.inline_data.map(|image| image.data))
    }
}

#[derive(Deserialize)]
struct Candidate {
    content: ResponseContent,
}

#[derive(Deserialize)]
struct ResponseContent {
    parts: Vec<ResponsePart>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResponsePart {
    inline_data: Option<InlineMedia>,
}

#[derive(Deserialize)]
struct InlineMedia {
    data: String,
}

impl ImageGenerationCapability for GeminiImageAdapter {
    fn model_spec(&self, _provider: &str, model: &str) -> Option<ImageModelSpec> {
        crate::ai::providers::image_model_catalog::image("gemini", model)
    }

    fn reference_support(&self, _provider: &str, model: &str) -> Option<ImageReferenceSupport> {
        let spec = self.model_spec("gemini", model)?;
        spec.input_modes
            .iter()
            .any(|mode| matches!(mode, crate::ai::contracts::ImageInputMode::ImageToImage))
            .then_some(ImageReferenceSupport {
                max_images: spec.max_reference_images,
                max_bytes_per_image: spec.max_bytes_per_image,
            })
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let endpoint = ctx.endpoint.trim_end_matches('/');
            let client = http_client();

            let encoded = if ctx.model.starts_with("imagen") {
                let url = format!("{endpoint}/models/{}:predict", ctx.model);
                let payload = json!({
                    "instances": [{ "prompt": req.prompt }],
                    "parameters": {
                        "sampleCount": 1,
                        "aspectRatio": req.require_aspect_ratio()?,
                    }
                });
                let send = client
                    .post(url)
                    .header("x-goog-api-key", secret)
                    .json(&payload)
                    .send();
                let response = tokio::select! {
                    biased;
                    _ = cancellation.cancelled() => {
                        return Err(AppError::cancelled("Image generation was cancelled"));
                    }
                    response = send => response.map_err(response::provider_error)?,
                };
                let data: Value = check_status(response).await?;
                data["predictions"][0]["bytesBase64Encoded"]
                    .as_str()
                    .ok_or_else(|| AppError::new("empty_response", "Imagen returned no image"))?
                    .to_string()
            } else {
                let url = format!("{endpoint}/models/{}:generateContent", ctx.model);
                let body = request_body(ctx, req, cancellation).await?;
                let send = client
                    .post(url)
                    .header("x-goog-api-key", secret)
                    .json(&body)
                    .send();
                let response = tokio::select! {
                    biased;
                    _ = cancellation.cancelled() => {
                        return Err(AppError::cancelled("Image generation was cancelled"));
                    }
                    response = send => response.map_err(response::provider_error)?,
                };
                let gemini_response: GeminiResponse = check_status(response).await?;
                gemini_response
                    .encoded_image()
                    .ok_or_else(|| AppError::new("empty_response", "Gemini returned no image"))?
            };

            let bytes = response::decode_image(&encoded)?;

            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt: None,
            })
        })
    }
}

/// A text-to-image request pins the aspect ratio. With references the pixels
/// decide the frame, so the request carries the prompt and the images only.
async fn request_body(
    ctx: &SecurityContext,
    req: &ImageGenerationInput,
    cancellation: &CancellationToken,
) -> AppResult<Value> {
    let mut parts = vec![json!({ "text": req.prompt })];
    for reference in req.references() {
        parts.push(uploaded_part(ctx, reference, cancellation).await?);
    }
    let mut generation_config = json!({ "responseModalities": ["IMAGE"] });
    if req.references().is_empty() {
        generation_config["imageConfig"] = json!({ "aspectRatio": req.require_aspect_ratio()? });
    }
    Ok(json!({
        "contents": [{ "parts": parts }],
        "generationConfig": generation_config,
    }))
}

async fn uploaded_part(
    ctx: &SecurityContext,
    reference: &ImageReference,
    cancellation: &CancellationToken,
) -> AppResult<Value> {
    let upload = super::upload::upload_ephemeral_file(
        ctx,
        reference.png.clone(),
        "image/png",
        "reference.png",
    );
    let file_uri = tokio::select! {
        _ = cancellation.cancelled() => return Err(AppError::cancelled("Image generation was cancelled")),
        uploaded = upload => uploaded?,
    };
    Ok(json!({ "fileData": { "mimeType": "image/png", "fileUri": file_uri } }))
}

pub(super) async fn check_status<T: serde::de::DeserializeOwned>(
    response: reqwest::Response,
) -> AppResult<T> {
    let status = response.status();
    if !status.is_success() {
        let text = response::read_text(response).await?;
        return Err(AppError::new("provider_request_failed", text));
    }
    response::read_json(response, response::MAX_IMAGE_JSON_BYTES).await
}
