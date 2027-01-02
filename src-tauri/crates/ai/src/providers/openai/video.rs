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
    transport::{http_client, media_base64, response, validate_endpoint, SecurityContext},
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};
use knovum_outbound_http::public_network::same_origin;

use super::{openai_endpoint, OpenAiGatewayMode};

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
            let mode = OpenAiGatewayMode::for_provider(&ctx.provider);
            let url = format!("{endpoint}/videos");
            let reply = match &req.task {
                VideoTaskInput::TextToVideo => {
                    let body = submission_payload(mode, &ctx.model, req);
                    http_client()
                        .post(url)
                        .bearer_auth(api_key)
                        .json(&body)
                        .send()
                        .await
                }
                VideoTaskInput::ImageToVideo { first_frame } => {
                    let form = build_multipart_form(mode, &ctx.model, req)?
                        .part("input_reference", png_part(first_frame, "first-frame.png")?);
                    http_client()
                        .post(url)
                        .bearer_auth(api_key)
                        .multipart(form)
                        .send()
                        .await
                }
                VideoTaskInput::FirstLastFrame {
                    first_frame,
                    last_frame,
                } => {
                    if mode == OpenAiGatewayMode::Direct {
                        return Err(AppError::capability_not_supported(
                            &ctx.model,
                            req.task.mode().label(),
                        ));
                    }
                    let form = build_multipart_form(mode, &ctx.model, req)?
                        .part("input_reference", png_part(first_frame, "first-frame.png")?)
                        .part("last_frame", png_part(last_frame, "last-frame.png")?);
                    http_client()
                        .post(url)
                        .bearer_auth(api_key)
                        .multipart(form)
                        .send()
                        .await
                }
                VideoTaskInput::ReferenceImages { images } => {
                    if mode == OpenAiGatewayMode::Direct {
                        return Err(AppError::capability_not_supported(
                            &ctx.model,
                            req.task.mode().label(),
                        ));
                    }
                    let mut form = build_multipart_form(mode, &ctx.model, req)?;
                    for (idx, image) in images.iter().enumerate() {
                        form = form.part(
                            "reference_images",
                            png_part(image, &format!("reference-{idx}.png"))?,
                        );
                    }
                    http_client()
                        .post(url)
                        .bearer_auth(api_key)
                        .multipart(form)
                        .send()
                        .await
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

fn build_multipart_form(
    mode: OpenAiGatewayMode,
    model: &str,
    req: &VideoGenerationInput,
) -> AppResult<Form> {
    let size = match mode {
        OpenAiGatewayMode::Managed => video_size(req.aspect_ratio, None),
        OpenAiGatewayMode::Direct => video_size(req.aspect_ratio, req.resolution.as_deref()),
    };
    let mut form = Form::new()
        .text("model", model.to_owned())
        .text("prompt", req.prompt.clone())
        .text("seconds", req.duration_seconds.to_string())
        .text("size", size.to_owned());
    if mode == OpenAiGatewayMode::Managed {
        if let Some(resolution) = req.resolution.as_deref() {
            form = form.text("resolution", resolution.to_owned());
        }
        if let Some(audio) = req.audio {
            form = form.text("audio", audio.to_string());
        }
    }
    Ok(form)
}

fn png_part(reference: &crate::contracts::MediaReference, file_name: &str) -> AppResult<Part> {
    let payload = reference.base64_payload().ok_or_else(|| {
        AppError::invalid("OpenAI video frame reference requires inline base64 PNG")
    })?;
    let png_bytes = media_base64::decode_image(payload)?;
    Part::bytes(png_bytes)
        .file_name(file_name.to_owned())
        .mime_str("image/png")
        .map_err(|error| AppError::invalid(error.to_string()))
}

pub(crate) fn submission_payload(
    mode: OpenAiGatewayMode,
    model: &str,
    req: &VideoGenerationInput,
) -> Value {
    let size = match mode {
        OpenAiGatewayMode::Managed => video_size(req.aspect_ratio, None),
        OpenAiGatewayMode::Direct => video_size(req.aspect_ratio, req.resolution.as_deref()),
    };
    let mut payload = json!({
        "model": model,
        "prompt": req.prompt,
        "seconds": req.duration_seconds.to_string(),
        "size": size,
    });
    if mode == OpenAiGatewayMode::Managed {
        if let Some(resolution) = req.resolution.as_deref() {
            payload["resolution"] = json!(resolution);
        }
        if let Some(audio) = req.audio {
            payload["audio"] = json!(audio);
        }
    }
    payload
}

pub(crate) fn video_size(aspect_ratio: VideoAspectRatio, resolution: Option<&str>) -> &'static str {
    let tier = resolution.unwrap_or("720p").trim().to_ascii_lowercase();
    match (tier.as_str(), aspect_ratio) {
        ("1080p", VideoAspectRatio::Widescreen) => "1792x1024",
        ("1080p", VideoAspectRatio::Vertical) => "1024x1792",
        ("1080p", VideoAspectRatio::Square) => "1024x1024",
        ("1080p", VideoAspectRatio::Standard) => "1440x1080",
        ("1080p", VideoAspectRatio::ClassicPortrait) => "1080x1440",
        ("480p", VideoAspectRatio::Widescreen) => "854x480",
        ("480p", VideoAspectRatio::Vertical) => "480x854",
        ("480p", VideoAspectRatio::Square) => "640x640",
        ("480p", VideoAspectRatio::Standard) => "640x480",
        ("480p", VideoAspectRatio::ClassicPortrait) => "480x640",
        (_, VideoAspectRatio::Widescreen) => "1280x720",
        (_, VideoAspectRatio::Vertical) => "720x1280",
        (_, VideoAspectRatio::Square) => "1024x1024",
        (_, VideoAspectRatio::Standard) => "1024x768",
        (_, VideoAspectRatio::ClassicPortrait) => "768x1024",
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

pub(crate) fn video_status_url(endpoint: &str, video_id: &str) -> AppResult<reqwest::Url> {
    validate_video_id(video_id)?;
    let mut url = validate_endpoint(openai_endpoint(endpoint))?;
    if url.query().is_some() || url.fragment().is_some() {
        return Err(AppError::invalid(
            "OpenAI API endpoint cannot contain a query or fragment",
        ));
    }
    url.path_segments_mut()
        .map_err(|()| AppError::invalid("OpenAI API endpoint cannot be a base URL"))?
        .pop_if_empty()
        .extend(["videos", video_id]);
    Ok(url)
}

pub(crate) fn video_content_url(endpoint: &str, video_id: &str) -> AppResult<reqwest::Url> {
    let mut url = video_status_url(endpoint, video_id)?;
    url.path_segments_mut()
        .map_err(|()| AppError::invalid("OpenAI API endpoint cannot be a base URL"))?
        .pop_if_empty()
        .push("content");
    Ok(url)
}

fn validate_video_id(video_id: &str) -> AppResult<()> {
    if video_id.is_empty()
        || video_id.len() > MAX_VIDEO_ID_BYTES
        || matches!(video_id, "." | "..")
        || !video_id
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
