use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::ProviderKind,
    transport::{http_client, response, SecurityContext},
};

/// Where an API offers no file reference the pixels have to travel in the JSON
/// body, which inflates them by about a third, so they are capped well below
/// the providers' request limits.
pub(crate) const MAX_INLINE_REFERENCE_BYTES: usize = 8 * 1024 * 1024;

/// The OpenAI-family request shapes that are verified to accept an image
/// alongside the prompt. Generating from pixels is the same request as
/// generating from text, with the image attached.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ReferenceApi {
    OpenAi,
    Grok,
    Doubao,
    OpenRouter,
    SiliconFlow,
}

impl ReferenceApi {
    /// The shape a configured model is verified to speak, if any.
    pub(crate) fn for_model(provider: &str, model: &str) -> Option<Self> {
        match (ProviderKind::parse(provider)?, model) {
            (ProviderKind::OpenAi, model)
                if matches!(
                    model,
                    "gpt-image-1-mini"
                        | "gpt-image-1.5"
                        | "gpt-image-2"
                        | "gpt-image-2-2026-04-21"
                        | "gpt-image-2.5-sunburst"
                        | "gpt-image-2.5-sunburst-2026-09-08"
                        | "gpt-image-2.5-flare"
                        | "gpt-image-2.5-flare-2026-09-08"
                        | "gpt-image-2.6-sunburst"
                        | "gpt-image-2.6-flare"
                ) => Some(Self::OpenAi),
            (ProviderKind::Grok, "grok-imagine-image-2.0") => Some(Self::Grok),
            (ProviderKind::Doubao, model) if model.starts_with("doubao-seedream-") => {
                Some(Self::Doubao)
            }
            (ProviderKind::OpenRouter, model) if supports_openrouter_references(model) => {
                Some(Self::OpenRouter)
            }
            (ProviderKind::SiliconFlow, model) if model.starts_with("Qwen/Qwen-Image-Edit") => {
                Some(Self::SiliconFlow)
            }
            _ => None,
        }
    }
}

fn supports_openrouter_references(model: &str) -> bool {
    model.starts_with("openai/gpt-image-")
        || model.starts_with("google/gemini-") && model.contains("-image")
        || model.starts_with("bytedance-seed/seedream-")
        || matches!(
            model,
            "black-forest-labs/flux.2-pro"
                | "black-forest-labs/flux.2-max"
                | "black-forest-labs/flux.2-flex"
                | "black-forest-labs/flux.2-klein-4b"
        )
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

/// Reference delivery follows one rule: with user-configured object storage
/// the pixels are uploaded once and the API fetches them by URL; without it
/// they travel inline as a data URI, inside the request-size budget.
pub(crate) async fn deliver_png(
    image: &[u8],
    cancellation: &CancellationToken,
) -> Result<String, String> {
    if crate::object_storage::available().await {
        let upload = crate::object_storage::upload_media(image.to_vec(), "image/png");
        return tokio::select! {
            _ = cancellation.cancelled() => Err("Image generation was cancelled".into()),
            url = upload => url.map_err(|error| error.to_string()),
        };
    }
    if image.len() > MAX_INLINE_REFERENCE_BYTES {
        return Err(format!(
            "Reference image exceeds the {} MiB inline limit; configure object storage for larger images",
            MAX_INLINE_REFERENCE_BYTES / (1024 * 1024),
        ));
    }
    if cancellation.is_cancelled() {
        return Err("Image generation was cancelled".into());
    }
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(image)))
}

pub(crate) async fn generate_from_reference(
    api: ReferenceApi,
    ctx: &SecurityContext,
    image: &[u8],
    prompt: &str,
    cancellation: &CancellationToken,
) -> Result<Vec<u8>, String> {
    generate_from_references(api, ctx, &[image], prompt, cancellation).await
}

/// Dispatches a set of reference images without collapsing their order or
/// silently dropping any item. Only APIs with documented multi-image payloads
/// accept more than one reference.
pub(crate) async fn generate_from_references(
    api: ReferenceApi,
    ctx: &SecurityContext,
    images: &[&[u8]],
    prompt: &str,
    cancellation: &CancellationToken,
) -> Result<Vec<u8>, String> {
    if images.is_empty() {
        return Err("At least one reference image is required".into());
    }
    if images.len() > 1
        && !matches!(
            api,
            ReferenceApi::OpenAi | ReferenceApi::Grok | ReferenceApi::Doubao
        )
    {
        return Err("This provider adapter does not support multiple reference images".into());
    }

    let endpoint = ctx.endpoint.trim_end_matches('/');
    let references = if api == ReferenceApi::OpenAi {
        Vec::new()
    } else {
        let mut delivered = Vec::with_capacity(images.len());
        for image in images {
            delivered.push(deliver_png(image, cancellation).await?);
        }
        delivered
    };
    let first_reference = references.first().map(String::as_str);
    let (path, body) = match api {
        ReferenceApi::OpenAi => ("images/edits", serde_json::Value::Null),
        ReferenceApi::Grok => {
            let image_references = references
                .iter()
                .map(|url| {
                    serde_json::json!({
                        "type": "image_url",
                        "url": url,
                    })
                })
                .collect::<Vec<_>>();
            let mut body = serde_json::json!({
                "model": ctx.model,
                "prompt": prompt,
            });
            if image_references.len() == 1 {
                body["image"] = image_references[0].clone();
            } else {
                body["images"] = serde_json::json!(image_references);
            }
            ("images/edits", body)
        },
        ReferenceApi::Doubao => (
            "images/generations",
            serde_json::json!({
                "model": ctx.model,
                "prompt": prompt,
                "image": if references.len() == 1 {
                    serde_json::json!(references[0])
                } else {
                    serde_json::json!(references)
                },
                "response_format": "url",
            }),
        ),
        ReferenceApi::OpenRouter => (
            "images",
            serde_json::json!({
                "model": ctx.model,
                "prompt": prompt,
                "input_references": [{
                    "type": "image_url",
                    "image_url": {"url": first_reference.ok_or("Image reference URL was not prepared")?},
                }],
            }),
        ),
        ReferenceApi::SiliconFlow => (
            "images/generations",
            serde_json::json!({
                "model": ctx.model,
                "prompt": prompt,
                "image": first_reference.ok_or("Image reference URL was not prepared")?,
            }),
        ),
    };
    let api_key = ctx.require_api_key().map_err(|error| error.to_string())?;
    let request = match api {
        ReferenceApi::OpenAi => {
            let mut form = reqwest::multipart::Form::new()
                .text("model", ctx.model.clone())
                .text("prompt", prompt.to_owned())
                .text("n", "1");
            for (index, image) in images.iter().enumerate() {
                let image_part = reqwest::multipart::Part::bytes(image.to_vec())
                    .file_name(format!("reference-{}.png", index + 1))
                    .mime_str("image/png")
                    .map_err(|error| error.to_string())?;
                form = form.part("image[]", image_part);
            }
            http_client()
                .post(format!("{endpoint}/{path}"))
                .bearer_auth(api_key)
                .multipart(form)
        }
        _ => http_client()
            .post(format!("{endpoint}/{path}"))
            .bearer_auth(api_key)
            .json(&body),
    };
    let send = request.send();
    let generated = tokio::select! {
        biased;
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
        ReferenceApi::OpenAi | ReferenceApi::Grok | ReferenceApi::Doubao | ReferenceApi::OpenRouter => {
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
