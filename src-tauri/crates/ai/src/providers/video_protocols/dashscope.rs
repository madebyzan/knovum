//! Alibaba Cloud DashScope / Qianwen AI Wan async video synthesis adapter.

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

use super::{dashscope_size, get_json, origin_root, post_json, reference_uri, validate_task_id};

pub struct DashscopeVideoAdapter;

impl VideoGenerationCapability for DashscopeVideoAdapter {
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
            let url = format!("{origin}/api/v1/services/aigc/video-generation/video-synthesis");
            let body = build_payload(&ctx.model, req)?;
            let reply = post_json(&url, api_key, &[("X-DashScope-Async", "enable")], &body).await?;
            let task_id = reply
                .pointer("/output/task_id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|id| !id.is_empty())
                .ok_or_else(|| {
                    AppError::new(
                        AppErrorCode::InvalidResponse,
                        "DashScope video response did not include output.task_id",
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
            let url = format!("{origin}/api/v1/tasks/{operation_id}");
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
    let mut input = json!({ "prompt": req.prompt });
    match &req.task {
        VideoTaskInput::TextToVideo => {}
        VideoTaskInput::ImageToVideo { first_frame } => {
            input["img_url"] = json!(reference_uri(first_frame)?);
        }
        VideoTaskInput::FirstLastFrame { .. } | VideoTaskInput::ReferenceImages { .. } => {
            return Err(AppError::capability_not_supported(
                model,
                req.task.mode().label(),
            ));
        }
    }
    let mut parameters = json!({
        "duration": req.duration_seconds,
        "prompt_extend": true,
    });
    if matches!(req.task, VideoTaskInput::TextToVideo) {
        parameters["size"] = json!(dashscope_size(req.aspect_ratio, req.resolution.as_deref()));
    }
    if let Some(resolution) = req.resolution.as_deref() {
        parameters["resolution"] = json!(resolution.to_ascii_uppercase());
    }
    if let Some(audio) = req.audio {
        parameters["audio"] = json!(audio);
    }
    Ok(json!({
        "model": model,
        "input": input,
        "parameters": parameters,
    }))
}

pub(super) fn parse_status(reply: &Value) -> AppResult<VideoGenerationStatus> {
    let status = reply
        .pointer("/output/task_status")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_ascii_uppercase();
    match status.as_str() {
        "PENDING" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
        "RUNNING" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        "SUCCEEDED" => {
            let video_url = reply
                .pointer("/output/video_url")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|u| !u.is_empty())
                .ok_or_else(|| {
                    AppError::new(
                        AppErrorCode::InvalidResponse,
                        "DashScope video succeeded without output.video_url",
                    )
                })?;
            Ok(VideoGenerationStatus::Succeeded {
                video_url: video_url.to_owned(),
            })
        }
        "FAILED" | "CANCELED" => {
            let message = reply
                .pointer("/output/message")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("DashScope video generation failed");
            Ok(VideoGenerationStatus::Failed {
                error_message: message.to_owned(),
            })
        }
        _ => Err(AppError::new(
            AppErrorCode::InvalidResponse,
            format!("Unexpected DashScope video status: {status}"),
        )),
    }
}
