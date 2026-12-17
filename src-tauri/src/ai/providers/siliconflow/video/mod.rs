//! The SiliconFlow video job: `/v1/video/submit` then `/v1/video/status`, both
//! POST, the second reading the `requestId` the first returned.

use futures::future::BoxFuture;
use serde::Deserialize;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{
        GeneratedVideo, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub(super) mod request;

pub struct SiliconFlowVideoAdapter;

#[derive(Deserialize)]
struct SubmitResponse {
    #[serde(rename = "requestId")]
    request_id: Option<String>,
    message: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct StatusResponse {
    status: String,
    #[serde(default)]
    results: Option<VideoResults>,
    #[serde(default)]
    reason: Option<String>,
}

#[derive(Deserialize)]
struct VideoResults {
    #[serde(default)]
    videos: Vec<VideoArtifact>,
}

#[derive(Deserialize)]
struct VideoArtifact {
    url: String,
}

impl VideoGenerationCapability for SiliconFlowVideoAdapter {
    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let endpoint = siliconflow_endpoint(&ctx.endpoint);
            let body = request::submission_payload(&ctx.model, req)?;

            let submission_response = http_client()
                .post(format!("{endpoint}/video/submit"))
                .bearer_auth(secret)
                .json(&body)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let submission_response: SubmitResponse =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;

            // A 200 with no `requestId` carries the platform's own reason.
            let task_id = submission_response.request_id.ok_or_else(|| {
                AppError::new(
                    crate::foundation::app_error::AppErrorCode::InvalidResponse,
                    submission_response
                        .message
                        .unwrap_or_else(|| "SiliconFlow returned no requestId".to_string()),
                )
            })?;

            Ok(VideoGenerationSubmission {
                operation_id: task_id,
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
            let endpoint = siliconflow_endpoint(&ctx.endpoint);
            let query_response = http_client()
                .post(format!("{endpoint}/video/status"))
                .bearer_auth(secret)
                .json(&request::status_body(task_id))
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let job: StatusResponse =
                response::read_json(query_response, response::MAX_CONTROL_JSON_BYTES).await?;
            parse_status(job)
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

/// `Succeed`, `InQueue`, `InProgress` and `Failed` are the whole set this
/// endpoint publishes; a fifth value would be a changed contract rather than a
/// job that failed. The result URL is valid for an hour, so it is fetched by
/// `materialize` as soon as it appears.
pub(super) fn parse_status(job: StatusResponse) -> AppResult<VideoGenerationStatus> {
    match job.status.as_str() {
        "Succeed" => {
            // `results.videos[0].url` is the documented result path.
            let video_url = job
                .results
                .and_then(|results| results.videos.into_iter().next())
                .map(|video| video.url)
                .ok_or_else(|| {
                    AppError::new(
                        crate::foundation::app_error::AppErrorCode::InvalidResponse,
                        "SiliconFlow returned no video url",
                    )
                })?;
            Ok(VideoGenerationStatus::Succeeded { video_url })
        }
        "InQueue" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
        "InProgress" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        "Failed" => Ok(VideoGenerationStatus::Failed {
            error_message: job
                .reason
                .unwrap_or_else(|| "SiliconFlow video task failed".to_string()),
        }),
        unknown => Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidResponse,
            format!("SiliconFlow returned an unknown video status: {unknown}"),
        )),
    }
}

/// Bases arrive with or without the version segment; the default is the China
/// host, which is the one that publishes the video models.
fn siliconflow_endpoint(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        "https://api.siliconflow.cn/v1".to_string()
    } else if trimmed.ends_with("/v1") {
        trimmed.to_string()
    } else {
        format!("{trimmed}/v1")
    }
}
