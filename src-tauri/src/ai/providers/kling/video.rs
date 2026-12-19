use futures::future::BoxFuture;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use super::video_task;
use crate::ai::{
    contracts::{
        GeneratedVideo, MediaForm, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

/// Kling's `/v1/videos` tasks. The adapter names no limits: a task arrives
/// already checked against the model's spec, with its pictures delivered in the
/// form declared here.
pub struct KlingVideoAdapter;

impl VideoGenerationCapability for KlingVideoAdapter {
    fn reference_forms(&self) -> &'static [MediaForm] {
        // Every picture field on these endpoints takes a URL the vendor fetches
        // or the pixels inline, and Kling has no file API to upload to, so
        // inline is the fallback rather than the only route.
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let (action, body) = video_task::create(&ctx.model, req)?;
            let url = format!("{}/v1/videos/{action}", ctx.endpoint.trim_end_matches('/'));
            let submission_response = http_client()
                .post(&url)
                .bearer_auth(super::auth::bearer_token(ctx.require_api_key()?)?)
                .json(&body)
                .send()
                .await
                .map_err(response::provider_error)?;
            if !submission_response.status().is_success() {
                return Err(AppError::new(
                    crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    response::read_text(submission_response).await?,
                ));
            }

            let submission: Value =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;
            let task_id = video_task::created_task_id(&submission)?;
            Ok(VideoGenerationSubmission {
                operation_id: format!("{action}/{task_id}"),
                provider: "kling".to_string(),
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
            // The operation id carries the path the task was created on, because
            // that path is the only one that answers for the task.
            let (action, task_id) = operation_id.split_once('/').ok_or_else(|| {
                AppError::invalid(format!(
                    "Malformed Kling video operation id '{operation_id}'"
                ))
            })?;
            let query_url = format!(
                "{}/v1/videos/{action}/{task_id}",
                ctx.endpoint.trim_end_matches('/')
            );
            let query_response = http_client()
                .get(&query_url)
                .bearer_auth(super::auth::bearer_token(ctx.require_api_key()?)?)
                .send()
                .await
                .map_err(response::provider_error)?;
            if !query_response.status().is_success() {
                return Err(AppError::new(
                    crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    response::read_text(query_response).await?,
                ));
            }

            let payload: Value =
                response::read_json(query_response, response::MAX_CONTROL_JSON_BYTES).await?;
            if payload["code"].as_i64().unwrap_or_default() != 0 {
                return Err(AppError::new(
                    crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    payload["message"]
                        .as_str()
                        .unwrap_or("Kling video task query failed"),
                ));
            }
            parse_status(
                payload["data"]["task_status"].as_str().unwrap_or_default(),
                &payload,
            )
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

/// Kling's published task statuses, with the video URL that comes with success.
fn parse_status(status: &str, payload: &Value) -> AppResult<VideoGenerationStatus> {
    match status {
        "succeed" => {
            let video_url = payload["data"]["task_result"]["videos"][0]["url"]
                .as_str()
                .ok_or_else(|| {
                    AppError::new(
                        crate::foundation::app_error::AppErrorCode::InvalidResponse,
                        "No video URL in Kling response",
                    )
                })?
                .to_string();
            Ok(VideoGenerationStatus::Succeeded { video_url })
        }
        "failed" => Ok(VideoGenerationStatus::Failed {
            error_message: payload["data"]["task_status_msg"]
                .as_str()
                .unwrap_or("Kling generation failed")
                .to_string(),
        }),
        "submitted" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
        "processing" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        _ => Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidResponse,
            "Kling returned an unknown video task status",
        )),
    }
}

#[cfg(test)]
#[path = "tests/video.rs"]
mod tests;
