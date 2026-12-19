//! The Together video job: `POST /v2/videos` to start one and
//! `GET /v2/videos/{id}` to read it back.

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

pub struct TogetherVideoAdapter;

#[derive(Deserialize)]
pub(super) struct TogetherVideoJob {
    id: Option<String>,
    status: Option<String>,
    #[serde(default)]
    outputs: Option<TogetherOutputs>,
    #[serde(default)]
    error: Option<TogetherError>,
}

#[derive(Deserialize)]
struct TogetherOutputs {
    video_url: Option<String>,
}

#[derive(Deserialize)]
struct TogetherError {
    message: Option<String>,
}

impl VideoGenerationCapability for TogetherVideoAdapter {
    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let secret = ctx.require_api_key()?;
            let endpoint = together_video_endpoint(&ctx.endpoint);
            let body = request::submission_payload(&ctx.model, req);

            let submission_response = http_client()
                .post(format!("{endpoint}/videos"))
                .bearer_auth(secret)
                .json(&body)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let job: TogetherVideoJob =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;

            // A rejected parameter arrives as a 200 job with an `error`, whose
            // code (`unsupportedParameter` among them) names what was refused.
            if let Some(error) = job.error {
                return Err(AppError::new(
                    crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    error.message.unwrap_or_else(|| "Submit failed".to_string()),
                ));
            }
            let task_id = job.id.ok_or_else(|| {
                AppError::new(
                    crate::foundation::app_error::AppErrorCode::InvalidResponse,
                    "Together returned no task ID",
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
            let endpoint = together_video_endpoint(&ctx.endpoint);
            let query_response = http_client()
                .get(format!("{endpoint}/videos/{task_id}"))
                .bearer_auth(secret)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let job: TogetherVideoJob =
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

/// The five states the job-status reference publishes. The API-reference schema
/// lists a shorter set, so the guide's superset is what a poller has to answer;
/// anything past it is a changed contract rather than a job that failed.
pub(super) fn parse_status(job: TogetherVideoJob) -> AppResult<VideoGenerationStatus> {
    let status = job.status.clone().unwrap_or_default();
    match status.as_str() {
        "completed" => {
            let video_url = job
                .outputs
                .and_then(|outputs| outputs.video_url)
                .ok_or_else(|| {
                    AppError::new(
                        crate::foundation::app_error::AppErrorCode::InvalidResponse,
                        "Together completed with no video URL",
                    )
                })?;
            Ok(VideoGenerationStatus::Succeeded { video_url })
        }
        "queued" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
        "in_progress" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        "failed" | "cancelled" => Ok(VideoGenerationStatus::Failed {
            error_message: job
                .error
                .and_then(|error| error.message)
                .unwrap_or_else(|| format!("Together video task {status} ended without a video")),
        }),
        unknown => Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidResponse,
            format!("Together returned an unknown video task status: {unknown}"),
        )),
    }
}

/// Together serves chat and images from `/v1` but video jobs from `/v2`.
fn together_video_endpoint(raw: &str) -> String {
    let base = raw.trim().trim_end_matches('/');
    let root = base
        .strip_suffix("/v2")
        .or_else(|| base.strip_suffix("/v1"))
        .unwrap_or(base);
    format!("{root}/v2")
}
