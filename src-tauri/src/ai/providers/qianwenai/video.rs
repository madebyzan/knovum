//! Video generation through the QianwenAI gateway.
//!
//! That gateway mirrors the DashScope native AIGC paths, request bodies and
//! task polling verbatim behind a single global root, so this adapter posts the
//! same protocol table instead of keeping a second copy that could drift.

use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use super::api_root;
use crate::ai::{
    contracts::{
        GeneratedVideo, MediaForm, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
    },
    providers::dashscope::protocol::{self, WanOutput},
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct QianwenAiVideoAdapter;

impl VideoGenerationCapability for QianwenAiVideoAdapter {
    /// Every Alibaba video field reads a public URL, an `oss://` temporary URL
    /// or a base64 data URI, so either delivered form is one the API takes.
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let root = api_root(&ctx.endpoint);
            let submission = protocol::create_wan_request(&ctx.model, req)?;
            let raw = http_client()
                .post(format!("{root}/{}", submission.path))
                .bearer_auth(secret)
                .header("X-DashScope-Async", "enable")
                .json(&submission.request)
                .send()
                .await
                .map_err(transport_error)?;
            let output = decode_video_envelope(raw).await?;
            Ok(VideoGenerationSubmission {
                operation_id: output.task_id,
                provider: ctx.provider.clone(),
                model: ctx.model.clone(),
            })
        })
    }

    fn status<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        task_id: &'a str,
    ) -> BoxFuture<'a, AppResult<VideoGenerationStatus>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let root = api_root(&ctx.endpoint);
            let raw = http_client()
                .get(format!("{root}/tasks/{task_id}"))
                .bearer_auth(secret)
                .send()
                .await
                .map_err(transport_error)?;
            let output = decode_video_envelope(raw).await?;
            parse_video_status(output)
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
            crate::ai::providers::video_materialize::materialize(
                self,
                ctx,
                req,
                cancellation,
                stage,
            )
            .await
        })
    }
}

async fn decode_video_envelope(raw: reqwest::Response) -> AppResult<WanOutput> {
    let status = raw.status();
    let envelope: protocol::WanResponse =
        response::read_json(raw, response::MAX_CONTROL_JSON_BYTES).await?;
    if !status.is_success() {
        return Err(video_api_error(envelope.code, envelope.message));
    }
    envelope
        .output
        .ok_or_else(|| video_api_error(envelope.code, envelope.message))
}

fn parse_video_status(output: WanOutput) -> AppResult<VideoGenerationStatus> {
    match output.task_status.as_str() {
        "SUCCEEDED" => {
            let video_url = output.video_url.ok_or_else(|| {
                AppError::new(
                    crate::foundation::app_error::AppErrorCode::EmptyResponse,
                    "Qianwen AI video task succeeded without a video URL",
                )
            })?;
            Ok(VideoGenerationStatus::Succeeded { video_url })
        }
        "PENDING" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
        "RUNNING" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        _ => Ok(VideoGenerationStatus::Failed {
            error_message: video_api_error(output.code, output.message).to_string(),
        }),
    }
}

fn video_api_error(code: Option<String>, message: Option<String>) -> AppError {
    let code = code.as_deref().unwrap_or("unknown");
    let message = message.as_deref().unwrap_or("request failed");
    AppError::new(
        crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
        format!("Qianwen AI video generation failed: {code} - {message}"),
    )
}

fn transport_error(error: impl std::fmt::Display) -> AppError {
    AppError::new(
        crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
        error.to_string(),
    )
}

#[cfg(test)]
#[path = "tests/video.rs"]
mod tests;
