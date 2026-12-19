use futures::future::BoxFuture;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use super::{base_resp, endpoint, file_api, video_task};
use crate::ai::{
    contracts::{
        GeneratedVideo, MediaForm, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

/// MiniMax Hailuo video: one path per task, polled by task id, with the finished
/// clip fetched through the file API.
pub struct MiniMaxVideoAdapter;

impl VideoGenerationCapability for MiniMaxVideoAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        // `first_frame_image` and `last_frame_image` each document a public URL or
        // a Base64 `data:` URI, which is the form the delivery layer builds inline,
        // so a person without object storage is not shut out of frame modes.
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let body = video_task::create(&ctx.model, req)?;
            let submission_response = http_client()
                .post(format!(
                    "{endpoint}/video_generation",
                    endpoint = endpoint(&ctx.endpoint)
                ))
                .bearer_auth(api_key)
                .json(&body)
                .send()
                .await
                .map_err(response::provider_error)?;
            if !submission_response.status().is_success() {
                let error_text = response::read_text(submission_response).await?;
                return Err(AppError::new(
                    crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    error_text,
                ));
            }

            let submission: Value =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;
            if let Some(rejection) =
                base_resp::rejection(&submission, "MiniMax video submission failed")
            {
                return Err(rejection);
            }
            let task_id = submission["task_id"].as_str().ok_or_else(|| {
                base_resp::unexpected("Missing task_id in MiniMax video response")
            })?;

            Ok(VideoGenerationSubmission {
                operation_id: task_id.to_string(),
                provider: "minimax".to_string(),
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
            let query_response = http_client()
                .get(format!(
                    "{}/query/video_generation",
                    endpoint(&ctx.endpoint)
                ))
                .query(&[("task_id", operation_id)])
                .bearer_auth(api_key)
                .send()
                .await
                .map_err(response::provider_error)?;
            if !query_response.status().is_success() {
                let error_text = response::read_text(query_response).await?;
                return Err(AppError::new(
                    crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    error_text,
                ));
            }

            let job: Value =
                response::read_json(query_response, response::MAX_CONTROL_JSON_BYTES).await?;
            match parse_status(job["status"].as_str().unwrap_or_default())? {
                MiniMaxTaskStatus::Success => {
                    // A finished task hands back a file id, and only the file API
                    // turns that into a URL that can be downloaded.
                    let file_id = job["file_id"].as_str().ok_or_else(|| {
                        base_resp::unexpected("Missing file_id in a succeeded MiniMax task")
                    })?;
                    Ok(VideoGenerationStatus::Succeeded {
                        video_url: file_api::download_url(ctx, api_key, file_id).await?,
                    })
                }
                MiniMaxTaskStatus::Fail => Ok(VideoGenerationStatus::Failed {
                    error_message: job["base_resp"]["status_msg"]
                        .as_str()
                        .unwrap_or("MiniMax video generation failed")
                        .to_string(),
                }),
                MiniMaxTaskStatus::Processing => {
                    Ok(VideoGenerationStatus::Processing { progress_pct: None })
                }
                MiniMaxTaskStatus::Pending => {
                    Ok(VideoGenerationStatus::Pending { progress_pct: None })
                }
            }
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

#[derive(Debug)]
enum MiniMaxTaskStatus {
    Success,
    Fail,
    Processing,
    Pending,
}

/// The statuses `/v1/query/video_generation` publishes.
fn parse_status(status: &str) -> AppResult<MiniMaxTaskStatus> {
    match status {
        "Success" => Ok(MiniMaxTaskStatus::Success),
        "Fail" => Ok(MiniMaxTaskStatus::Fail),
        "Processing" => Ok(MiniMaxTaskStatus::Processing),
        "Preparing" | "Queueing" => Ok(MiniMaxTaskStatus::Pending),
        _ => Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidResponse,
            "MiniMax returned an unknown video task status",
        )),
    }
}

#[cfg(test)]
#[path = "tests/video.rs"]
mod tests;
