//! MiniMax Hailuo / H3 v2 async video generation adapter.

use futures::future::BoxFuture;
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

use super::{get_json, origin_root, post_json, reference_uri, validate_task_id};

pub struct MinimaxVideoAdapter;

impl VideoGenerationCapability for MinimaxVideoAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::InlineBase64, MediaForm::PublicUrl]
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let origin = origin_root(&ctx.endpoint)?;
            let url = format!("{origin}/v2/video_generation");
            let body = build_payload(&ctx.model, req)?;
            let reply = post_json(&url, api_key, &[], &body).await?;
            let task_id = reply
                .get("task_id")
                .or_else(|| reply.pointer("/task/id"))
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    AppError::new(
                        AppErrorCode::InvalidResponse,
                        "MiniMax video response did not include task_id",
                    )
                })?;
            validate_task_id(task_id)?;
            Ok(VideoGenerationSubmission {
                operation_id: task_id.to_owned(),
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
            let origin = origin_root(&ctx.endpoint)?;
            let url = format!("{origin}/v2/query/video_generation/{operation_id}");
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
        .map(|res| res.trim().to_ascii_uppercase())
        .filter(|res| !res.is_empty())
        .unwrap_or_else(|| "768P".to_owned());
    let mut body = json!({
        "model": model,
        "prompt": req.prompt,
        "duration": req.duration_seconds,
        "ratio": req.aspect_ratio.as_str(),
        "resolution": resolution,
    });
    match &req.task {
        VideoTaskInput::TextToVideo => {}
        VideoTaskInput::ImageToVideo { first_frame } => {
            body["first_frame_image"] = json!(reference_uri(first_frame)?);
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            body["first_frame_image"] = json!(reference_uri(first_frame)?);
            body["last_frame_image"] = json!(reference_uri(last_frame)?);
        }
        VideoTaskInput::ReferenceImages { .. } => {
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
        .pointer("/task/status")
        .or_else(|| reply.get("status"))
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_ascii_lowercase();
    match status.as_str() {
        "queued" | "queueing" | "preparing" | "pending" => {
            Ok(VideoGenerationStatus::Pending { progress_pct: None })
        }
        "processing" | "running" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        "succeeded" | "success" | "completed" => {
            let video_url = reply
                .pointer("/task/content/url")
                .or_else(|| reply.pointer("/content/url"))
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|u| !u.is_empty())
                .ok_or_else(|| {
                    AppError::new(
                        AppErrorCode::InvalidResponse,
                        "MiniMax video succeeded without content.url",
                    )
                })?;
            Ok(VideoGenerationStatus::Succeeded {
                video_url: video_url.to_owned(),
            })
        }
        "failed" | "fail" => {
            let message = reply
                .pointer("/task/error/message")
                .or_else(|| reply.pointer("/base_resp/status_msg"))
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("MiniMax video generation failed");
            Ok(VideoGenerationStatus::Failed {
                error_message: message.to_owned(),
            })
        }
        _ => Err(AppError::new(
            AppErrorCode::InvalidResponse,
            format!("Unexpected MiniMax video status: {status}"),
        )),
    }
}
