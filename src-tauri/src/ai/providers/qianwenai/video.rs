use futures::future::BoxFuture;
use serde::{Deserialize, Serialize};
use tokio_util::sync::CancellationToken;

use super::api_root;
use crate::ai::{
    contracts::{
        GeneratedVideo, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct QianwenAiVideoAdapter;

#[derive(Serialize)]
struct VideoSynthesisPayload<'a> {
    model: &'a str,
    input: VideoInput<'a>,
    parameters: VideoParameters<'a>,
}

#[derive(Serialize)]
struct VideoInput<'a> {
    prompt: &'a str,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    media: Vec<VideoMediaReference<'a>>,
}

#[derive(Serialize)]
struct VideoMediaReference<'a> {
    #[serde(rename = "type")]
    kind: &'static str,
    url: &'a str,
}

#[derive(Serialize)]
struct VideoParameters<'a> {
    resolution: &'static str,
    ratio: &'a str,
    duration: u8,
    prompt_extend: bool,
    watermark: bool,
}

#[derive(Deserialize)]
struct VideoEnvelope {
    output: Option<VideoTaskOutput>,
    code: Option<String>,
    message: Option<String>,
}

#[derive(Deserialize)]
struct VideoTaskOutput {
    task_id: String,
    task_status: String,
    video_url: Option<String>,
    code: Option<String>,
    message: Option<String>,
}

impl VideoGenerationCapability for QianwenAiVideoAdapter {
    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let root = api_root(&ctx.endpoint);
            let payload = build_video_payload(
                &ctx.model,
                &req.prompt,
                &req.ratio,
                req.duration_seconds,
                &req.reference_images,
            );
            let raw = http_client()
                .post(format!(
                    "{root}/services/aigc/video-generation/video-synthesis"
                ))
                .bearer_auth(secret)
                .header("X-DashScope-Async", "enable")
                .json(&payload)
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
            crate::ai::capabilities::video::materialize(self, ctx, req, cancellation, stage).await
        })
    }
}

fn build_video_payload<'a>(
    model: &'a str,
    prompt: &'a str,
    ratio: &'a str,
    duration_seconds: u8,
    references: &'a [String],
) -> VideoSynthesisPayload<'a> {
    VideoSynthesisPayload {
        model,
        input: VideoInput {
            prompt,
            media: references
                .iter()
                .map(|url| VideoMediaReference {
                    kind: "reference_image",
                    url,
                })
                .collect(),
        },
        parameters: VideoParameters {
            resolution: "720P",
            ratio,
            duration: duration_seconds,
            prompt_extend: true,
            watermark: false,
        },
    }
}

async fn decode_video_envelope(raw: reqwest::Response) -> AppResult<VideoTaskOutput> {
    let status = raw.status();
    let envelope: VideoEnvelope =
        response::read_json(raw, response::MAX_CONTROL_JSON_BYTES).await?;
    if !status.is_success() {
        return Err(video_api_error(envelope.code, envelope.message));
    }
    envelope
        .output
        .ok_or_else(|| video_api_error(envelope.code, envelope.message))
}

fn parse_video_status(output: VideoTaskOutput) -> AppResult<VideoGenerationStatus> {
    match output.task_status.as_str() {
        "SUCCEEDED" => {
            let video_url = output.video_url.ok_or_else(|| {
                AppError::new(
                    "empty_response",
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
        "provider_request_failed",
        format!("Qianwen AI video generation failed: {code} - {message}"),
    )
}

fn transport_error(error: impl std::fmt::Display) -> AppError {
    AppError::new("provider_request_failed", error.to_string())
}

#[cfg(test)]
#[path = "tests/video.rs"]
mod tests;
