use std::time::{Duration, Instant};

use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use super::api_root;
use crate::ai::{
    contracts::{
        GeneratedImage, ImageGenerationCapability, ImageGenerationInput, ImageReferenceSupport,
    },
    providers::image_references,
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct QianwenAiImageAdapter;

const MAX_REFERENCE_BYTES: usize = 10 * 1024 * 1024;
const IMAGE_TASK_TIMEOUT: Duration = Duration::from_secs(300);
const INITIAL_POLL_INTERVAL: Duration = Duration::from_millis(1500);
const POLL_STEP: Duration = Duration::from_millis(750);
const MAX_POLL_INTERVAL: Duration = Duration::from_secs(5);

#[derive(Deserialize)]
struct ApiEnvelope {
    output: Option<TaskOutput>,
    code: Option<String>,
    message: Option<String>,
}

#[derive(Deserialize)]
struct TaskOutput {
    task_id: Option<String>,
    task_status: Option<String>,
    results: Option<Vec<GeneratedAsset>>,
    choices: Option<Vec<MultimodalChoice>>,
    code: Option<String>,
    message: Option<String>,
}

#[derive(Deserialize)]
struct GeneratedAsset {
    url: String,
    actual_prompt: Option<String>,
}

#[derive(Deserialize)]
struct MultimodalChoice {
    message: MultimodalMessage,
}

#[derive(Deserialize)]
struct MultimodalMessage {
    content: Vec<MultimodalPart>,
}

#[derive(Deserialize)]
struct MultimodalPart {
    image: Option<String>,
}

struct ImageSubmission {
    path: &'static str,
    async_header: bool,
    body: Value,
}

impl ImageGenerationCapability for QianwenAiImageAdapter {
    fn reference_support(&self, _provider: &str, _model: &str) -> Option<ImageReferenceSupport> {
        Some(ImageReferenceSupport {
            max_images: 1,
            max_bytes_per_image: MAX_REFERENCE_BYTES,
        })
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>> {
        Box::pin(async move {
            let submission = if let Some(reference) = req.references().first() {
                let reference_url = image_references::deliver_png(&reference.png, cancellation)
                    .await
                    .map_err(map_delivery_error)?;
                build_reference_submission(&ctx.model, &reference_url, &req.prompt)
            } else {
                build_text_submission(&ctx.model, &req.prompt, req.require_aspect_ratio()?)
            };
            let (bytes, revised_prompt) = submit_and_collect(ctx, submission, cancellation).await?;
            Ok(GeneratedImage {
                bytes,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
                revised_prompt,
            })
        })
    }
}

fn uses_async_image_endpoint(model: &str) -> bool {
    model.starts_with("wan2.6-")
        || model.starts_with("wan2.7-")
        || model.starts_with("qwen-image-3")
}

fn build_text_submission(model: &str, prompt: &str, ratio: &str) -> ImageSubmission {
    let size = frame_size(model, ratio);
    if uses_async_image_endpoint(model) {
        return ImageSubmission {
            path: "services/aigc/image-generation/generation",
            async_header: true,
            body: json!({
                "model": model,
                "input": { "messages": [{ "role": "user", "content": [{ "text": prompt }] }] },
                "parameters": { "size": size, "n": 1, "prompt_extend": true, "watermark": false }
            }),
        };
    }
    if model.starts_with("wanx") || model.starts_with("wan2.") {
        return ImageSubmission {
            path: "services/aigc/text2image/image-synthesis",
            async_header: true,
            body: json!({
                "model": model,
                "input": { "prompt": prompt },
                "parameters": { "size": size, "n": 1, "prompt_extend": true, "watermark": false }
            }),
        };
    }
    ImageSubmission {
        path: "services/aigc/multimodal-generation/generation",
        async_header: false,
        body: json!({
            "model": model,
            "input": { "messages": [{ "role": "user", "content": [{ "text": prompt }] }] },
            "parameters": { "size": size, "n": 1, "prompt_extend": true, "watermark": false }
        }),
    }
}

fn build_reference_submission(model: &str, reference_url: &str, prompt: &str) -> ImageSubmission {
    let (path, async_header) = if uses_async_image_endpoint(model) {
        ("services/aigc/image-generation/generation", true)
    } else {
        ("services/aigc/multimodal-generation/generation", false)
    };
    ImageSubmission {
        path,
        async_header,
        body: json!({
            "model": model,
            "input": {
                "messages": [{
                    "role": "user",
                    "content": [{ "image": reference_url }, { "text": prompt }]
                }]
            },
            "parameters": { "n": 1, "prompt_extend": true, "watermark": false }
        }),
    }
}

async fn submit_and_collect(
    ctx: &SecurityContext,
    submission: ImageSubmission,
    cancellation: &CancellationToken,
) -> AppResult<(Vec<u8>, Option<String>)> {
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("Image generation was cancelled"));
    }
    let root = api_root(&ctx.endpoint);
    let secret = ctx.require_api_key()?;
    let mut request = http_client()
        .post(format!("{root}/{}", submission.path))
        .bearer_auth(secret)
        .json(&submission.body);
    if submission.async_header {
        request = request.header("X-DashScope-Async", "enable");
    }
    let response = send_cancellable(request.send(), cancellation).await?;
    let output = decode_envelope(response).await?;
    if let Some((url, revised_prompt)) = extract_generated_image(&output) {
        let bytes = fetch_image_bytes(url, cancellation).await?;
        return Ok((bytes, revised_prompt));
    }
    let task_id = output.task_id.ok_or_else(|| {
        AppError::new(
            "invalid_response",
            "Qianwen AI image response contained neither an image URL nor a task ID",
        )
    })?;
    poll_image_task(ctx, &root, &task_id, cancellation).await
}

async fn poll_image_task(
    ctx: &SecurityContext,
    root: &str,
    task_id: &str,
    cancellation: &CancellationToken,
) -> AppResult<(Vec<u8>, Option<String>)> {
    let deadline = Instant::now() + IMAGE_TASK_TIMEOUT;
    let mut interval = INITIAL_POLL_INTERVAL;
    loop {
        if Instant::now() >= deadline {
            return Err(AppError::new(
                "provider_request_failed",
                "Qianwen AI image generation timed out",
            ));
        }
        tokio::select! {
            biased;
            _ = cancellation.cancelled() => {
                return Err(AppError::cancelled("Image generation was cancelled"));
            }
            _ = tokio::time::sleep(interval) => {}
        }
        if interval < MAX_POLL_INTERVAL {
            interval = (interval + POLL_STEP).min(MAX_POLL_INTERVAL);
        }
        let secret = ctx.require_api_key()?;
        let response = send_cancellable(
            http_client()
                .get(format!("{root}/tasks/{task_id}"))
                .bearer_auth(secret)
                .send(),
            cancellation,
        )
        .await?;
        let output = decode_envelope(response).await?;
        match output.task_status.as_deref() {
            Some("SUCCEEDED") => {
                let (url, revised_prompt) = extract_generated_image(&output).ok_or_else(|| {
                    AppError::new(
                        "invalid_response",
                        "Qianwen AI image task succeeded without an image URL",
                    )
                })?;
                let bytes = fetch_image_bytes(url, cancellation).await?;
                return Ok((bytes, revised_prompt));
            }
            Some("PENDING" | "RUNNING") => continue,
            _ => return Err(api_error(output.code, output.message)),
        }
    }
}

async fn decode_envelope(raw: reqwest::Response) -> AppResult<TaskOutput> {
    let status = raw.status();
    let envelope: ApiEnvelope = response::read_json(raw, response::MAX_CONTROL_JSON_BYTES).await?;
    if !status.is_success() {
        return Err(api_error(envelope.code, envelope.message));
    }
    envelope
        .output
        .ok_or_else(|| api_error(envelope.code, envelope.message))
}

async fn send_cancellable(
    future: impl std::future::Future<Output = Result<reqwest::Response, reqwest::Error>>,
    cancellation: &CancellationToken,
) -> AppResult<reqwest::Response> {
    tokio::select! {
        biased;
        _ = cancellation.cancelled() => Err(AppError::cancelled("Image generation was cancelled")),
        outcome = future => outcome.map_err(|e| AppError::new("provider_request_failed", e.to_string())),
    }
}

async fn fetch_image_bytes(url: &str, cancellation: &CancellationToken) -> AppResult<Vec<u8>> {
    tokio::select! {
        biased;
        _ = cancellation.cancelled() => Err(AppError::cancelled("Image generation was cancelled")),
        bytes = response::download_image(url) => bytes,
    }
}

fn extract_generated_image(output: &TaskOutput) -> Option<(&str, Option<String>)> {
    if let Some(asset) = output.results.as_ref().and_then(|items| items.first()) {
        return Some((asset.url.as_str(), asset.actual_prompt.clone()));
    }
    output
        .choices
        .as_ref()?
        .iter()
        .flat_map(|choice| &choice.message.content)
        .find_map(|part| part.image.as_deref().map(|url| (url, None)))
}

fn frame_size(model: &str, ratio: &str) -> &'static str {
    if model.starts_with("qwen-image-max") || model.starts_with("qwen-image-plus") {
        return match ratio {
            "3:2" | "16:9" => "1664*928",
            "4:3" => "1472*1104",
            "3:4" => "1104*1472",
            "2:3" | "9:16" => "928*1664",
            _ => "1328*1328",
        };
    }
    match ratio {
        "3:2" | "4:3" => "1536*1024",
        "2:3" | "3:4" => "1024*1536",
        "16:9" => "1920*1080",
        "9:16" => "1080*1920",
        _ => "1328*1328",
    }
}

fn api_error(code: Option<String>, message: Option<String>) -> AppError {
    let code = code.as_deref().unwrap_or("unknown");
    let message = message.as_deref().unwrap_or("request failed");
    AppError::new(
        "provider_request_failed",
        format!("Qianwen AI image generation failed: {code} - {message}"),
    )
}

fn map_delivery_error(message: String) -> AppError {
    if message == "Image generation was cancelled" {
        AppError::cancelled(message)
    } else {
        AppError::new("provider_request_failed", message)
    }
}

#[cfg(test)]
#[path = "tests/image.rs"]
mod tests;
