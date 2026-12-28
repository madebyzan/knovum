//! The image surface of the Gemini API.
//!
//! One request shape: `generateContent` with the prompt and one part per
//! picture. Imagen's `:predict` verb is gone from both surfaces — the Gemini API
//! shut `imagen-4.0-*` down on 2026-08-17 and Vertex discontinued it on
//! 2026-06-30 — so the branch that used to send it has been deleted along with
//! the model ids it matched.

use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{
        GeneratedImage, ImageGenerationCapability, ImageGenerationInput, MediaForm, MediaReference,
    },
    transport::{http_client, media_base64, response, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppResult};

pub struct GeminiImageAdapter;

/// A Space renders its references as PNG, and both part kinds declare that.
const REFERENCE_MIME_TYPE: &str = "image/png";

#[derive(Deserialize)]
struct GeminiResponse {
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
    /// `generateContent` fetches a URL given in `fileData` and reads pixels
    /// given in `inlineData`, so the shorter body wins when object storage is
    /// configured. How many pictures a model reads is the catalog's, not here.
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        // The request is synchronous and `capabilities::image` races the whole
        // call against the token, so there is no mid-request abort to wire.
        _cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let endpoint = ctx.endpoint.trim_end_matches('/');
            let url = format!("{endpoint}/models/{}:generateContent", ctx.model);

            let response = http_client()
                .post(url)
                .header("x-goog-api-key", secret)
                .json(&generate_content_payload(req))
                .send()
                .await
                .map_err(response::provider_error)?;
            let encoded = check_status::<GeminiResponse>(response)
                .await?
                .encoded_image()
                .ok_or_else(|| {
                    AppError::new(
                        knovum_foundation::app_error::AppErrorCode::EmptyResponse,
                        "Gemini returned no image",
                    )
                })?;

            Ok(GeneratedImage {
                bytes: media_base64::decode_image(&encoded)?,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt: None,
            })
        })
    }
}

/// The request body: the words first, then every picture in the order it was
/// attached.
///
/// A frame is asked for only when one was chosen. `ImageGenerationInput` leaves
/// it unset when nobody picked a ratio, which is how an edit keeps the frame of
/// the picture it is changing.
pub(super) fn generate_content_payload(req: &ImageGenerationInput) -> Value {
    let mut parts = vec![json!({ "text": req.prompt })];
    parts.extend(req.references.iter().map(reference_part));
    let mut generation_config = json!({ "responseModalities": ["IMAGE"] });
    let mut image_config = serde_json::Map::new();
    if let Some(aspect_ratio) = req.aspect_ratio {
        image_config.insert("aspectRatio".to_owned(), json!(aspect_ratio.as_str()));
    }
    if let Some(resolution) = req.resolution.as_deref() {
        let normalized = if let Some(prefix) = resolution.strip_suffix('k') {
            format!("{prefix}K")
        } else {
            resolution.to_owned()
        };
        image_config.insert("imageSize".to_owned(), json!(normalized));
    }
    if !image_config.is_empty() {
        generation_config["imageConfig"] = Value::Object(image_config);
    }
    json!({
        "contents": [{ "role": "user", "parts": parts }],
        "generationConfig": generation_config,
    })
}

/// A picture in whichever form it was delivered: `inlineData.data` is base64 on
/// its own, while `fileData.fileUri` takes the URL, including a publicly
/// reachable object-storage URL.
fn reference_part(reference: &MediaReference) -> Value {
    match reference.base64_payload() {
        Some(pixels) => json!({
            "inlineData": { "mimeType": REFERENCE_MIME_TYPE, "data": pixels }
        }),
        None => json!({
            "fileData": {
                "fileUri": reference.as_location(),
                "mimeType": REFERENCE_MIME_TYPE,
            }
        }),
    }
}

async fn check_status<T: serde::de::DeserializeOwned>(response: reqwest::Response) -> AppResult<T> {
    let status = response.status();
    if !status.is_success() {
        let text = response::read_text(response).await?;
        return Err(AppError::new(
            knovum_foundation::app_error::AppErrorCode::ProviderRequestFailed,
            text,
        ));
    }
    response::read_json(response, response::MAX_IMAGE_JSON_BYTES).await
}
