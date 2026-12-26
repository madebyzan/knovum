//! Standard OpenAI Videos API adapter (`POST /videos`, `GET /videos/{id}`, `GET /videos/{id}/content`).

use futures::future::BoxFuture;
use reqwest::{
    header::{HeaderMap, HeaderValue, AUTHORIZATION},
    multipart::{Form, Part},
};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{
        GeneratedVideo, MediaForm, VideoAspectRatio, VideoGenerationCapability,
        VideoGenerationInput, VideoGenerationStageCallback, VideoGenerationStatus,
        VideoGenerationSubmission, VideoTaskInput,
    },
    transport::{http_client, response, validate_endpoint, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};
use knovum_outbound_http::public_network::same_origin;

use super::openai_endpoint;

const MAX_VIDEO_ID_BYTES: usize = 512;

pub struct OpenAiVideoAdapter;

#[derive(Deserialize)]
struct VideoJobResponse {
    id: Option<String>,
    status: Option<String>,
    progress: Option<u8>,
    error: Option<VideoJobError>,
}

#[derive(Deserialize)]
struct VideoJobError {
    message: Option<String>,
}

impl VideoGenerationCapability for OpenAiVideoAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::InlineBase64]
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let endpoint = openai_endpoint(&ctx.endpoint);
            let url = format!("{endpoint}/videos");
            let reply = match &req.task {
                VideoTaskInput::TextToVideo => {
                    let body = submission_payload(&ctx.model, req);
                    http_client()
                        .post(url)
                        .bearer_auth(api_key)
                        .json(&body)
                        .send()
                        .await
                }
                VideoTaskInput::ImageToVideo { first_frame } => {
                    let payload = first_frame.base64_payload().ok_or_else(|| {
                        AppError::invalid("OpenAI video input_reference requires inline base64 PNG")
                    })?;
                    let png_bytes = response::decode_image(payload)?;
                    let form = Form::new()
                        .text("model", ctx.model.clone())
                        .text("prompt", req.prompt.clone())
                        .text("seconds", req.duration_seconds.to_string())
                        .text("size", video_size(req.aspect_ratio).to_owned())
                        .part(
                            "input_reference",
                            Part::bytes(png_bytes)
                                .file_name("first-frame.png")
                                .mime_str("image/png")
                                .map_err(|error| AppError::invalid(error.to_string()))?,
                        );
                    http_client()
                        .post(url)
                        .bearer_auth(api_key)
                        .multipart(form)
                        .send()
                        .await
                }
                VideoTaskInput::FirstLastFrame { .. } | VideoTaskInput::ReferenceImages { .. } => {
                    return Err(AppError::capability_not_supported(
                        &ctx.model,
                        req.task.mode().label(),
                    ));
                }
            }
            .map_err(response::provider_error)?;

            if !reply.status().is_success() {
                return Err(AppError::new(
                    AppErrorCode::ProviderRequestFailed,
                    response::read_text(reply).await?,
                ));
            }

            let job: VideoJobResponse =
                response::read_json(reply, response::MAX_CONTROL_JSON_BYTES).await?;
            let video_id = job.id.filter(|id| !id.trim().is_empty()).ok_or_else(|| {
                AppError::new(
                    AppErrorCode::InvalidResponse,
                    "OpenAI Videos response did not include a video id",
                )
            })?;
            video_status_url(&ctx.endpoint, &video_id)?;

            Ok(VideoGenerationSubmission {
                operation_id: video_id,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
            })
        })
    }

    fn status<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        operation_id: &'a str,
    ) -> BoxFuture<'a, AppResult<VideoGenerationStatus>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let status_url = video_status_url(&ctx.endpoint, operation_id)?;
            let reply = http_client()
                .get(status_url)
                .bearer_auth(api_key)
                .send()
                .await
                .map_err(response::provider_error)?;
            if !reply.status().is_success() {
                return Err(AppError::new(
                    AppErrorCode::ProviderRequestFailed,
                    response::read_text(reply).await?,
                ));
            }
            let job: VideoJobResponse =
                response::read_json(reply, response::MAX_CONTROL_JSON_BYTES).await?;
            parse_status(&ctx.endpoint, operation_id, job)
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
            crate::providers::video_materialize::materialize(self, ctx, req, cancellation, stage)
                .await
        })
    }

    fn result_download_headers(
        &self,
        ctx: &SecurityContext,
        url: &reqwest::Url,
    ) -> AppResult<HeaderMap> {
        let mut headers = HeaderMap::new();
        if same_origin(url, &validate_endpoint(&ctx.endpoint)?) {
            let token = format!("Bearer {}", ctx.require_api_key()?);
            headers.insert(
                AUTHORIZATION,
                HeaderValue::from_str(&token).map_err(|_| {
                    AppError::invalid("AI provider API key is not a valid request header")
                })?,
            );
        }
        Ok(headers)
    }
}

pub(crate) fn submission_payload(model: &str, req: &VideoGenerationInput) -> Value {
    json!({
        "model": model,
        "prompt": req.prompt,
        "seconds": req.duration_seconds.to_string(),
        "size": video_size(req.aspect_ratio),
    })
}

pub(crate) fn video_size(aspect_ratio: VideoAspectRatio) -> &'static str {
    match aspect_ratio {
        VideoAspectRatio::Widescreen => "1280x720",
        VideoAspectRatio::Vertical => "720x1280",
        VideoAspectRatio::Square => "1024x1024",
        VideoAspectRatio::Standard => "1024x768",
        VideoAspectRatio::ClassicPortrait => "768x1024",
    }
}

fn parse_status(
    endpoint: &str,
    operation_id: &str,
    job: VideoJobResponse,
) -> AppResult<VideoGenerationStatus> {
    match job.status.as_deref() {
        Some("queued") => Ok(VideoGenerationStatus::Pending {
            progress_pct: job.progress,
        }),
        Some("in_progress") => Ok(VideoGenerationStatus::Processing {
            progress_pct: job.progress,
        }),
        Some("completed") => Ok(VideoGenerationStatus::Succeeded {
            video_url: video_content_url(endpoint, operation_id)?.to_string(),
        }),
        Some("failed") => Ok(VideoGenerationStatus::Failed {
            error_message: job
                .error
                .and_then(|err| err.message)
                .filter(|msg| !msg.trim().is_empty())
                .unwrap_or_else(|| "Video generation failed".to_owned()),
        }),
        other => Err(AppError::new(
            AppErrorCode::InvalidResponse,
            format!(
                "Unexpected OpenAI video status: {}",
                other.unwrap_or("missing")
            ),
        )),
    }
}

pub(crate) fn video_status_url(endpoint: &str, id: &str) -> AppResult<reqwest::Url> {
    validate_video_id(id)?;
    let base = validate_endpoint(openai_endpoint(endpoint))?;
    if base.query().is_some() || base.fragment().is_some() {
        return Err(AppError::invalid(
            "OpenAI API endpoint cannot contain a query or fragment",
        ));
    }
    reqwest::Url::parse(&format!(
        "{}/videos/{id}",
        base.as_str().trim_end_matches('/')
    ))
    .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))
}

pub(crate) fn video_content_url(endpoint: &str, id: &str) -> AppResult<reqwest::Url> {
    let status = video_status_url(endpoint, id)?;
    reqwest::Url::parse(&format!("{status}/content"))
        .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))
}

fn validate_video_id(id: &str) -> AppResult<()> {
    if id.is_empty()
        || id.len() > MAX_VIDEO_ID_BYTES
        || matches!(id, "." | "..")
        || !id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
    {
        return Err(AppError::new(
            AppErrorCode::InvalidResponse,
            "OpenAI Videos returned an invalid video id",
        ));
    }
    Ok(())
}
