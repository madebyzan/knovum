use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use super::{endpoint, protocol};
use crate::ai::{
    contracts::{
        GeneratedVideo, MediaForm, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct DashScopeVideoAdapter;

impl VideoGenerationCapability for DashScopeVideoAdapter {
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
            let endpoint = endpoint(&ctx.endpoint);
            let submission = protocol::create_wan_request(&ctx.model, req)?;

            let submission_response = http_client()
                .post(format!("{endpoint}/{}", submission.path))
                .bearer_auth(secret)
                .header("X-DashScope-Async", "enable")
                .json(&submission.request)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let submission_response: protocol::WanResponse =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;

            let task = submission_response.output.ok_or_else(|| {
                response_error(submission_response.code, submission_response.message)
            })?;

            Ok(VideoGenerationSubmission {
                operation_id: task.task_id,
                provider: "dashscope".to_string(),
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
            let endpoint = endpoint(&ctx.endpoint);
            let client = http_client();

            let query_response = client
                .get(format!("{endpoint}/tasks/{task_id}"))
                .bearer_auth(secret)
                .send()
                .await
                .map_err(response::provider_error)?
                .error_for_status()
                .map_err(response::provider_error)?;
            let query_response: protocol::WanResponse =
                response::read_json(query_response, response::MAX_CONTROL_JSON_BYTES).await?;

            let output = query_response
                .output
                .ok_or_else(|| response_error(query_response.code, query_response.message))?;

            match output.task_status.as_str() {
                "SUCCEEDED" => {
                    let video_url = output.video_url.ok_or_else(|| {
                        AppError::new(
                            crate::foundation::app_error::AppErrorCode::EmptyResponse,
                            "Wan returned no video URL",
                        )
                    })?;
                    Ok(VideoGenerationStatus::Succeeded { video_url })
                }
                "PENDING" => Ok(VideoGenerationStatus::Pending { progress_pct: None }),
                "RUNNING" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
                _ => {
                    let err = response_error(output.code, output.message);
                    Ok(VideoGenerationStatus::Failed {
                        error_message: err.to_string(),
                    })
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

fn response_error(code: Option<String>, message: Option<String>) -> AppError {
    let code = code.as_deref().unwrap_or("unknown");
    let message = message.as_deref().unwrap_or("request failed");
    AppError::new(
        crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
        format!("{code}: {message}"),
    )
}
