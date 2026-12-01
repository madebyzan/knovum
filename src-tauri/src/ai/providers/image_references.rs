//! The OpenAI-family request shapes that take a picture alongside the prompt.
//!
//! Generating from pixels is the same request as generating from text, with the
//! image attached; what differs is where each vendor's API puts it. The pixels
//! arrive already delivered by `reference_delivery`, so a shape only has to name
//! its own field.

use serde::Deserialize;
use serde_json::json;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{ImageAspectRatio, MediaReference, ProviderKind},
    transport::{http_client, response, SecurityContext},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ReferenceApi {
    Grok,
    Doubao,
    OpenRouter,
    SiliconFlow,
}

impl ReferenceApi {
    /// The shape a provider's reference requests use, when its API has one.
    ///
    /// Which *models* take a reference is the catalog's answer, not this one:
    /// the shared layer has already refused a reference the model's spec does
    /// not allow, so all that is left is naming the vendor's field.
    pub(crate) fn for_provider(provider: ProviderKind) -> Option<Self> {
        match provider {
            ProviderKind::Grok => Some(Self::Grok),
            ProviderKind::Doubao => Some(Self::Doubao),
            ProviderKind::OpenRouter => Some(Self::OpenRouter),
            ProviderKind::SiliconFlow => Some(Self::SiliconFlow),
            ProviderKind::OpenAi
            | ProviderKind::OpenAiCompatible
            | ProviderKind::Groq
            | ProviderKind::Mistral
            | ProviderKind::StepFun
            | ProviderKind::Baidu
            | ProviderKind::SenseNova
            | ProviderKind::Zhipu
            | ProviderKind::Together => None,
            // A provider with its own image adapter never reaches this table.
            ProviderKind::Anthropic
            | ProviderKind::Gemini
            | ProviderKind::DashScope
            | ProviderKind::QianwenAi
            | ProviderKind::DeepSeek
            | ProviderKind::Kling
            | ProviderKind::Moonshot
            | ProviderKind::MiniMax
            | ProviderKind::Ollama
            | ProviderKind::Perplexity
            | ProviderKind::Cohere
            | ProviderKind::Hunyuan
            | ProviderKind::Baichuan
            | ProviderKind::Spark
            | ProviderKind::Cerebras
            | ProviderKind::Fireworks
            | ProviderKind::LmStudio => None,
        }
    }
}

#[derive(Deserialize)]
struct ImageResponse {
    data: Vec<ImageContentReference>,
}

#[derive(Deserialize)]
struct SiliconFlowImageResponse {
    images: Vec<ImageContentReference>,
}

#[derive(Deserialize)]
struct ImageContentReference {
    b64_json: Option<String>,
    url: Option<String>,
}

/// One request per vendor shape, carrying every picture the model was given.
///
/// The shared layer has already refused a count the model's spec does not
/// allow, so a shape serialises the whole set: dropping all but the first is
/// exactly the silent truncation this contract exists to prevent.
pub(crate) async fn generate_from_reference(
    api: ReferenceApi,
    ctx: &SecurityContext,
    references: &[MediaReference],
    aspect_ratio: Option<ImageAspectRatio>,
    prompt: &str,
    cancellation: &CancellationToken,
) -> Result<Vec<u8>, String> {
    let endpoint = ctx.endpoint.trim_end_matches('/');
    let locations = references
        .iter()
        .map(MediaReference::as_location)
        .collect::<Vec<_>>();
    let (path, body) = build_request(
        api,
        &ctx.model,
        ctx.provider.as_str(),
        &locations,
        aspect_ratio,
        prompt,
    )?;
    let send = http_client()
        .post(format!("{endpoint}/{path}"))
        .bearer_auth(ctx.require_api_key().map_err(|error| error.to_string())?)
        .json(&body)
        .send();
    let generated = tokio::select! {
        _ = cancellation.cancelled() => return Err("Image generation was cancelled".into()),
        response = send => response.map_err(|error| error.to_string())?,
    };
    if !generated.status().is_success() {
        return Err(response::read_text(generated)
            .await
            .map_err(|error| error.to_string())?);
    }
    let image = match api {
        ReferenceApi::SiliconFlow => {
            let response: SiliconFlowImageResponse =
                response::read_json(generated, response::MAX_IMAGE_JSON_BYTES)
                    .await
                    .map_err(|error| error.to_string())?;
            response.images.into_iter().next()
        }
        ReferenceApi::Grok | ReferenceApi::Doubao | ReferenceApi::OpenRouter => {
            let response: ImageResponse =
                response::read_json(generated, response::MAX_IMAGE_JSON_BYTES)
                    .await
                    .map_err(|error| error.to_string())?;
            response.data.into_iter().next()
        }
    }
    .ok_or("Image generation returned no image")?;
    if let Some(encoded) = image.b64_json {
        return response::decode_image(&encoded).map_err(|error| error.to_string());
    }
    let url = image.url.ok_or("Image generation returned no image")?;
    tokio::select! {
        biased;
        _ = cancellation.cancelled() => Err("Image generation was cancelled".into()),
        bytes = response::download_image(&url) => bytes.map_err(|error| error.to_string()),
    }
}

pub(super) fn build_request(
    api: ReferenceApi,
    model: &str,
    provider: &str,
    locations: &[&str],
    aspect_ratio: Option<ImageAspectRatio>,
    prompt: &str,
) -> Result<(&'static str, serde_json::Value), String> {
    let (path, mut body) = match api {
        // xAI edits take `images[]` of `{url}` entries; a single picture is the
        // same list of one, and the output frame follows the first unless the
        // request names one.
        ReferenceApi::Grok => (
            "images/edits",
            json!({
                "model": model,
                "prompt": prompt,
                "images": locations.iter().map(|url| json!({ "url": url })).collect::<Vec<_>>(),
            }),
        ),
        // Ark reads `image` as a string or as an array of strings, and takes an
        // explicit pixel size rather than a ratio.
        ReferenceApi::Doubao => (
            "images/generations",
            json!({
                "model": model,
                "prompt": prompt,
                "image": match locations {
                    [only] => json!(only),
                    many => json!(many),
                },
                "response_format": "url",
            }),
        ),
        ReferenceApi::OpenRouter => (
            "images",
            json!({
                "model": model,
                "prompt": prompt,
                "input_references": locations
                    .iter()
                    .map(|url| json!({ "type": "image_url", "image_url": { "url": url } }))
                    .collect::<Vec<_>>(),
            }),
        ),
        // SiliconFlow carries the primary picture in `image` and up to two more
        // in `image2` and `image3` (used by Qwen-Image-Edit-2509).
        ReferenceApi::SiliconFlow => {
            if locations.is_empty() || locations.len() > 3 {
                return Err("SiliconFlow image editing takes 1 to 3 reference images".into());
            }
            let mut body = json!({
                "model": model,
                "prompt": prompt,
                "image": locations[0],
            });
            if let Some(second) = locations.get(1) {
                body["image2"] = json!(second);
            }
            if let Some(third) = locations.get(2) {
                body["image3"] = json!(third);
            }
            ("images/generations", body)
        }
    };
    if let Some(ratio) = aspect_ratio {
        match api {
            ReferenceApi::Grok | ReferenceApi::OpenRouter => {
                body["aspect_ratio"] = json!(ratio.as_str());
            }
            ReferenceApi::Doubao => {
                let (width, height) =
                    crate::ai::providers::openai::image::request::pixels(provider, ratio);
                body["size"] = json!(format!("{width}x{height}"));
            }
            ReferenceApi::SiliconFlow => {
                let (width, height) =
                    crate::ai::providers::openai::image::request::pixels(provider, ratio);
                body["image_size"] = json!(format!("{width}x{height}"));
            }
        }
    }
    Ok((path, body))
}

#[cfg(test)]
#[path = "tests/image_references.rs"]
mod tests;
