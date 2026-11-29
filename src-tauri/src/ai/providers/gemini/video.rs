use base64::{engine::general_purpose::STANDARD, Engine};
use futures::future::BoxFuture;
use reqwest::header::{HeaderMap, HeaderValue};
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{
        GeneratedVideo, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
        VideoModelSpec, VideoTaskInput,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};
use crate::foundation::public_network::same_origin;

pub struct GeminiVideoAdapter;

impl VideoGenerationCapability for GeminiVideoAdapter {
    fn model_spec(&self, _model: &str) -> Option<VideoModelSpec> {
        None
    }

    /// Veo only accepts pure base64 pixels, never a URL, so references stay
    /// inline instead of taking an object-storage round trip.
    fn accepts_reference_urls(&self) -> bool {
        false
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let model = ctx.model.as_str();

            let ratio = match req.ratio.as_str() {
                "9:16" | "portrait" => "9:16",
                "1:1" | "square" => "1:1",
                _ => "16:9",
            };

            let mut instance = serde_json::json!({
                "prompt": req.prompt,
                "aspectRatio": ratio,
            });
            match &req.input {
                VideoTaskInput::TextToVideo => {}
                VideoTaskInput::ImageToVideo { image } => {
                    // Veo only accepts pure base64 pixels, never a URL.
                    let encoded = if let Some((_, payload)) = image.split_once(";base64,") {
                        payload.to_string()
                    } else if image.starts_with("http://") || image.starts_with("https://") {
                        let bytes = response::download_image(image).await?;
                        STANDARD.encode(bytes)
                    } else {
                        return Err(AppError::invalid(
                            "Veo reference images must be a data URI or an http(s) URL",
                        ));
                    };
                    instance["image"] = serde_json::json!({ "bytesBase64Encoded": encoded });
                }
                VideoTaskInput::FirstLastFrame { .. }
                | VideoTaskInput::ReferenceImages { .. } => {
                    return Err(AppError::capability_not_supported(
                        ctx.provider(),
                        "this video input mode",
                    ));
                }
            }

            let payload = serde_json::json!({
                "instances": [instance],
                "parameters": {
                    "sampleCount": 1,
                    "durationSeconds": req.duration_seconds,
                }
            });

            let endpoint = ctx.endpoint.trim_end_matches('/');
            let submit_url = format!("{endpoint}/models/{model}:predictLongRunning");
            let client = http_client();

            let submission_response = client
                .post(&submit_url)
                .header("x-goog-api-key", api_key)
                .header("Content-Type", "application/json")
                .json(&payload)
                .send()
                .await
                .map_err(|e| AppError::new("provider_request_failed", e.to_string()))?;

            if !submission_response.status().is_success() {
                let error_text = response::read_text(submission_response).await?;
                return Err(AppError::new("provider_request_failed", error_text));
            }

            let initial_payload: serde_json::Value =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;

            let operation_name = initial_payload["name"]
                .as_str()
                .ok_or_else(|| AppError::new("invalid_response", "Missing operation name"))?
                .to_string();
            operation_url(&ctx.endpoint, &operation_name)?;

            Ok(VideoGenerationSubmission {
                operation_id: operation_name,
                provider: "gemini".to_string(),
                model: model.to_string(),
            })
        })
    }

    fn status<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        task_id: &'a str,
    ) -> BoxFuture<'a, AppResult<VideoGenerationStatus>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let poll_url = operation_url(&ctx.endpoint, task_id)?;
            let client = http_client();

            let poll_response = client
                .get(poll_url)
                .header("x-goog-api-key", api_key)
                .send()
                .await
                .map_err(|e| AppError::new("provider_request_failed", e.to_string()))?;

            if !poll_response.status().is_success() {
                let error_text = response::read_text(poll_response).await?;
                return Err(AppError::new("provider_request_failed", error_text));
            }

            let operation_status: serde_json::Value =
                response::read_json(poll_response, response::MAX_CONTROL_JSON_BYTES).await?;

            if let Some(err) = operation_status["error"]["message"].as_str() {
                return Ok(VideoGenerationStatus::Failed {
                    error_message: err.to_string(),
                });
            }

            if operation_status["done"].as_bool().unwrap_or(false) {
                let sample = &operation_status["response"]["generateVideoResponse"]
                    ["generatedSamples"][0]["video"];
                let video_url = if let Some(b64) = sample["bytesBase64Encoded"].as_str() {
                    format!("data:video/mp4;base64,{b64}")
                } else if let Some(uri) = sample["uri"].as_str() {
                    uri.to_string()
                } else {
                    return Err(AppError::new(
                        "invalid_response",
                        "No video content in Veo response",
                    ));
                };
                return Ok(VideoGenerationStatus::Succeeded { video_url });
            }

            Ok(VideoGenerationStatus::Processing { progress_pct: None })
        })
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
        cancellation: &'a CancellationToken,
        stage: VideoGenerationStageCallback<'a>,
    ) -> BoxFuture<'a, AppResult<GeneratedVideo>> {
        Box::pin(async move {
            crate::ai::capabilities::video::materialize(self, ctx, req, cancellation, stage).await
        })
    }

    fn result_download_headers(
        &self,
        ctx: &SecurityContext,
        url: &reqwest::Url,
    ) -> AppResult<HeaderMap> {
        let mut headers = HeaderMap::new();
        // Veo result URLs served from the configured endpoint need the API key.
        if same_origin(
            url,
            &crate::ai::transport::validate_endpoint(&ctx.endpoint)?,
        ) {
            headers.insert(
                "x-goog-api-key",
                HeaderValue::from_str(ctx.require_api_key()?).map_err(|_| {
                    AppError::invalid("Gemini API key is not a valid request header")
                })?,
            );
        }
        Ok(headers)
    }
}

pub(super) fn operation_url(endpoint: &str, name: &str) -> AppResult<reqwest::Url> {
    if name.is_empty()
        || name.len() > 4096
        || name.starts_with("v1beta/")
        || name.split('/').any(|segment| {
            segment.is_empty()
                || matches!(segment, "." | "..")
                || !segment
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
        })
    {
        return Err(AppError::new(
            "invalid_response",
            "Gemini returned an invalid operation resource name",
        ));
    }
    let base = crate::ai::transport::validate_endpoint(endpoint)?;
    if base.query().is_some() || base.fragment().is_some() {
        return Err(AppError::invalid(
            "Gemini API endpoint cannot contain a query or fragment",
        ));
    }
    reqwest::Url::parse(&format!("{}/{name}", base.as_str().trim_end_matches('/')))
        .map_err(|error| AppError::new("invalid_response", error.to_string()))
}
