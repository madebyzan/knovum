use futures::future::BoxFuture;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use super::{endpoint, response_status};
use crate::{
    contracts::{
        GeneratedImage, ImageGenerationCapability, ImageGenerationInput, ImageInputMode, MediaForm,
    },
    transport::{http_client, response, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppResult};

/// MiniMax `image-01` and `image-01-live`: a synchronous generation that answers
/// with a URL to download.
pub struct MiniMaxImageAdapter;

impl ImageGenerationCapability for MiniMaxImageAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        // `subject_reference.image_file` documents a public URL or a Base64
        // `data:` URI, so inline pixels remain a route for a person who has not
        // configured object storage.
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        _cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let body = create_request(&ctx.model, req)?;
            let generation_response = http_client()
                .post(format!(
                    "{endpoint}/image_generation",
                    endpoint = endpoint(&ctx.endpoint)
                ))
                .bearer_auth(secret)
                .json(&body)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let generation: Value =
                response::read_json(generation_response, response::MAX_CONTROL_JSON_BYTES).await?;
            if let Some(rejection) =
                response_status::rejection(&generation, "MiniMax image generation failed")
            {
                return Err(rejection);
            }

            // The documented shape puts the finished pictures in `data.image_urls`;
            // `response_format` above is what asked for a URL rather than pixels.
            let image_url = generation["data"]["image_urls"]
                .as_array()
                .and_then(|image_urls| image_urls.last())
                .and_then(Value::as_str)
                .ok_or_else(|| response_status::unexpected("MiniMax returned no image URL"))?;

            let image_bytes = response::download_image(image_url).await?;
            Ok(GeneratedImage {
                bytes: image_bytes,
                provider: "minimax".to_string(),
                model: ctx.model.clone(),
                revised_prompt: None,
            })
        })
    }
}

/// `/v1/image_generation` takes the requested frame as a ratio and, for
/// image-to-image, one character subject.
///
/// The ratio is left out when nobody asked for one, which is how an attached
/// picture keeps the frame the person already sees.
fn create_request(model: &str, request: &ImageGenerationInput) -> AppResult<Value> {
    let mut body = json!({
        "model": model,
        "prompt": request.prompt,
        "response_format": "url",
    });
    if let Some(aspect_ratio) = request.aspect_ratio {
        body["aspect_ratio"] = json!(aspect_ratio.as_str());
    }
    match request.references.as_slice() {
        [] => {}
        [reference] => {
            body["subject_reference"] =
                json!({ "type": "character", "image_file": reference.as_location() });
        }
        // The API documents one subject holding one picture, so a second
        // reference is refused rather than quietly left out.
        [_, ..] => {
            let mode = ImageInputMode::of(request.references.len());
            return Err(AppError::capability_not_supported(model, mode.label()));
        }
    }
    Ok(body)
}

#[cfg(test)]
#[path = "tests/image.rs"]
mod tests;
