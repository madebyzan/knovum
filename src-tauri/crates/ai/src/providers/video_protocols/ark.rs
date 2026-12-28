//! ByteDance ModelArk / Volcengine Ark Seedance async video generation adapter.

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

use super::{base_url, get_json, post_json, reference_uri, validate_task_id};

pub struct ArkVideoAdapter;

impl VideoGenerationCapability for ArkVideoAdapter {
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
            let base = base_url(&ctx.endpoint)?;
            let url = format!("{base}/contents/generations/tasks");
            let body = build_payload(&ctx.model, req)?;
            let reply = post_json(&url, api_key, &[], &body).await?;
            let id = reply
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    AppError::new(
                        AppErrorCode::InvalidResponse,
                        "ModelArk video response did not include id",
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
            let url = format!("{base}/contents/generations/tasks/{operation_id}");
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
    let mut content = vec![json!({ "type": "text", "text": req.prompt })];
    match &req.task {
        VideoTaskInput::TextToVideo => {}
        VideoTaskInput::ImageToVideo { first_frame } => {
            content.push(json!({
                "type": "image_url",
                "image_url": { "url": reference_uri(first_frame)? },
                "role": "first_frame",
            }));
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            content.push(json!({
                "type": "image_url",
                "image_url": { "url": reference_uri(first_frame)? },
                "role": "first_frame",
            }));
            content.push(json!({
                "type": "image_url",
                "image_url": { "url": reference_uri(last_frame)? },
                "role": "last_frame",
            }));
        }
        VideoTaskInput::ReferenceImages { .. } => {
            return Err(AppError::capability_not_supported(
                model,
                req.task.mode().label(),
            ));
        }
    }
    let mut body = json!({
        "model": model,
        "content": content,
        "ratio": req.aspect_ratio.as_str(),
        "duration": req.duration_seconds,
    });
    if let Some(resolution) = req.resolution.as_deref() {
        body["resolution"] = json!(resolution.to_ascii_lowercase());
    }
    if let Some(audio) = req.audio {
        body["generate_audio"] = json!(audio);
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
        "running" | "processing" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        "succeeded" | "completed" => {
            let direct = reply
                .pointer("/content/video_url")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|u| !u.is_empty());
            let from_array = reply
                .get("content")
                .and_then(Value::as_array)
                .and_then(|items| {
                    items.iter().find_map(|item| {
                        item.get("video_url")
                            .and_then(Value::as_str)
                            .map(str::trim)
                            .filter(|u| !u.is_empty())
                    })
                });
            let video_url = direct.or(from_array).ok_or_else(|| {
                AppError::new(
                    AppErrorCode::InvalidResponse,
                    "ModelArk video succeeded without content.video_url",
                )
            })?;
            Ok(VideoGenerationStatus::Succeeded {
                video_url: video_url.to_owned(),
            })
        }
        "failed" | "cancelled" | "canceled" => {
            let message = reply
                .pointer("/error/message")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("ModelArk video generation failed");
            Ok(VideoGenerationStatus::Failed {
                error_message: message.to_owned(),
            })
        }
        _ => Err(AppError::new(
            AppErrorCode::InvalidResponse,
            format!("Unexpected ModelArk video status: {status}"),
        )),
    }
}
