use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use super::{endpoint, protocol};
use crate::ai::{
    contracts::{
        GeneratedVideo, ProviderKind, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
        VideoModelSpec, VideoTaskInput,
    },
    providers::video_model_catalog,
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct DashScopeVideoAdapter;

impl VideoGenerationCapability for DashScopeVideoAdapter {
    fn model_spec(&self, model: &str) -> Option<VideoModelSpec> {
        video_model_catalog::video(ProviderKind::DashScope, model)
    }
    fn accepts_reference_urls(&self) -> bool { true }

    fn submit<'a>(&'a self, ctx: &'a SecurityContext, req: &'a VideoGenerationInput)
        -> BoxFuture<'a, AppResult<VideoGenerationSubmission>>
    {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let root = endpoint(&ctx.endpoint);
            let kf2v = matches!(ctx.model.as_str(),
                "wan2.2-kf2v-flash" | "wan2.1-kf2v-plus" | "wanx2.1-kf2v-plus");
            let (path, body) = if kf2v {
                let VideoTaskInput::FirstLastFrame { first_frame, last_frame } = &req.input else {
                    return Err(AppError::invalid("This Wan model requires explicit first and last frames"));
                };
                ("services/aigc/image2video/video-synthesis",
                    protocol::create_kf2v_request(&ctx.model, &req.prompt, first_frame, last_frame, req.duration_seconds))
            } else {
                ("services/aigc/video-generation/video-synthesis",
                    serde_json::to_value(protocol::create_wan_request(
                        &ctx.model, &req.prompt, &req.ratio, req.duration_seconds, &req.input
                    )).map_err(|error| AppError::internal(error.to_string()))?)
            };
            let response = http_client().post(format!("{root}/{path}"))
                .bearer_auth(secret).header("X-DashScope-Async","enable").json(&body)
                .send().await.map_err(response::provider_error)?.error_for_status()
                .map_err(response::provider_error)?;
            let envelope: protocol::WanResponse =
                response::read_json(response, response::MAX_CONTROL_JSON_BYTES).await?;
            let task = envelope.output.ok_or_else(|| response_error(envelope.code, envelope.message))?;
            Ok(VideoGenerationSubmission { operation_id: task.task_id, provider: ctx.provider.clone(), model: ctx.model.clone() })
        })
    }

    fn status<'a>(&'a self, ctx: &'a SecurityContext, task_id: &'a str)
        -> BoxFuture<'a, AppResult<VideoGenerationStatus>>
    {
        Box::pin(async move {
            let response = http_client().get(format!("{}/tasks/{task_id}", endpoint(&ctx.endpoint)))
                .bearer_auth(ctx.require_api_key()?).send().await
                .map_err(response::provider_error)?.error_for_status().map_err(response::provider_error)?;
            let envelope: protocol::WanResponse =
                response::read_json(response, response::MAX_CONTROL_JSON_BYTES).await?;
            let output = envelope.output.ok_or_else(|| response_error(envelope.code, envelope.message))?;
            match output.task_status.as_str() {
                "SUCCEEDED" => Ok(VideoGenerationStatus::Succeeded {
                    video_url: output.video_url.ok_or_else(|| AppError::new("empty_response","Wan returned no video URL"))?
                }),
                "PENDING" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
                "RUNNING" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
                _ => {
                    let error = response_error(output.code, output.message);
                    Ok(VideoGenerationStatus::Failed { error_message: error.to_string() })
                }
            }
        })
    }

    fn generate<'a>(&'a self, ctx: &'a SecurityContext, req: &'a VideoGenerationInput,
        cancellation: &'a CancellationToken, stage: VideoGenerationStageCallback<'a>)
        -> BoxFuture<'a, AppResult<GeneratedVideo>>
    {
        Box::pin(async move {
            crate::ai::capabilities::video::materialize(self, ctx, req, cancellation, stage).await
        })
    }
}

fn response_error(code: Option<String>, message: Option<String>) -> AppError {
    AppError::new("provider_request_failed", format!(
        "{}: {}", code.as_deref().unwrap_or("unknown"), message.as_deref().unwrap_or("request failed")
    ))
}
