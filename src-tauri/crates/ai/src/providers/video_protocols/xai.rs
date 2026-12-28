//! xAI Grok Imagine Video async generation adapter (`POST /v1/videos/generations`, `GET /v1/videos/{id}`).

use futures::future::BoxFuture;
use reqwest::header::HeaderMap;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{
        GeneratedVideo, MediaForm, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
        VideoTaskInput,
    },
    transport::SecurityContext,
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

use super::{
    base_url, get_json, post_json, reference_uri, same_origin_bearer_headers, validate_task_id,
};

pub struct XaiVideoAdapter;

impl VideoGenerationCapability for XaiVideoAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::InlineBase64, MediaForm::PublicUrl]
    }

    fn result_download_headers(
        &self,
        ctx: &SecurityContext,
        url: &reqwest::Url,
    ) -> AppResult<HeaderMap> {
        same_origin_bearer_headers(ctx, url)
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let base = base_url(&ctx.endpoint)?;
            let url = format!("{base}/videos/generations");
            let body = build_payload(&ctx.model, req)?;
            let reply = post_json(&url, api_key, &[], &body).await?;
            let id = reply
                .get("request_id")
                .or_else(|| reply.get("id"))
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    AppError::new(
                        AppErrorCode::InvalidResponse,
                        "xAI video response did not include request_id",
                    )
                })?;
            validate_task_id(id)?;
            Ok(VideoGenerationSubmission {
                operation_id: id.to_owned(),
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
            validate_task_id(operation_id)?;
            let api_key = ctx.require_api_key()?;
            let base = base_url(&ctx.endpoint)?;
            let url = format!("{base}/videos/{operation_id}");
            let reply = get_json(&url, api_key).await?;
            parse_status(&reply)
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
}

pub(super) fn build_payload(model: &str, req: &VideoGenerationInput) -> AppResult<Value> {
    let resolution = req
        .resolution
        .as_deref()
        .map(str::to_ascii_lowercase)
        .unwrap_or_else(|| "720p".to_owned());
    let mut body = json!({
        "model": model,
        "prompt": req.prompt,
        "duration": req.duration_seconds,
        "aspect_ratio": req.aspect_ratio.as_str(),
        "resolution": resolution,
    });
    match &req.task {
        VideoTaskInput::TextToVideo => {}
        VideoTaskInput::ImageToVideo { first_frame } => {
            body["image"] = json!({ "url": reference_uri(first_frame)? });
        }
        VideoTaskInput::FirstLastFrame { .. } | VideoTaskInput::ReferenceImages { .. } => {
            return Err(AppError::capability_not_supported(
                model,
                req.task.mode().label(),
            ));
        }
    }
    Ok(body)
}

pub(super) fn parse_status(reply: &Value) -> AppResult<VideoGenerationStatus> {
    let status = reply
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_ascii_lowercase();
    match status.as_str() {
        "queued" | "pending" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
        "processing" | "in_progress" => {
            Ok(VideoGenerationStatus::Processing { progress_pct: None })
        }
        "completed" | "done" | "succeeded" => {
            let video_url = reply
                .get("url")
                .or_else(|| reply.pointer("/video/url"))
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|u| !u.is_empty())
                .ok_or_else(|| {
                    AppError::new(
                        AppErrorCode::InvalidResponse,
                        "xAI video completed without url",
                    )
                })?;
            Ok(VideoGenerationStatus::Succeeded {
                video_url: video_url.to_owned(),
            })
        }
        "failed" | "error" => {
            let message = reply
                .pointer("/error/message")
                .or_else(|| reply.get("error"))
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("xAI video generation failed");
            Ok(VideoGenerationStatus::Failed {
                error_message: message.to_owned(),
            })
        }
        _ => Err(AppError::new(
            AppErrorCode::InvalidResponse,
            format!("Unexpected xAI video status: {status}"),
        )),
    }
}
