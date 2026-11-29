use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use super::endpoint;
use crate::ai::{
    contracts::{
        GeneratedVideo, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission, VideoModelSpec, VideoTaskInput,
    },
    transport::{http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct MiniMaxVideoAdapter;

impl VideoGenerationCapability for MiniMaxVideoAdapter {
    fn model_spec(&self, _model: &str) -> Option<VideoModelSpec> {
        None
    }

    fn accepts_reference_urls(&self) -> bool {
        false
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let model = ctx.model.as_str();
            let mut payload = serde_json::json!({ "prompt": req.prompt, "model": model });
            match &req.input {
                VideoTaskInput::TextToVideo => {}
                VideoTaskInput::ImageToVideo { image } => {
                    payload["first_frame_image"] = serde_json::json!(image);
                }
                VideoTaskInput::FirstLastFrame { .. } | VideoTaskInput::ReferenceImages { .. } => {
                    return Err(AppError::capability_not_supported(ctx.provider(), "this video input mode"));
                }
            }

            let endpoint = endpoint(&ctx.endpoint);
            let submission_response = http_client()
                .post(format!("{endpoint}/video_generation"))
                .bearer_auth(api_key)
                .json(&payload)
                .send()
                .await
                .map_err(response::provider_error)?;

            if !submission_response.status().is_success() {
                let error_text = response::read_text(submission_response).await?;
                return Err(AppError::new("provider_request_failed", error_text));
            }

            let submission_response_body: serde_json::Value =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;
            let task_id = submission_response_body["task_id"]
                .as_str()
                .ok_or_else(|| parse_err("Missing task_id in MiniMax video response"))?
                .to_string();

            Ok(VideoGenerationSubmission {
                operation_id: task_id,
                provider: "minimax".to_string(),
                model: model.to_string(),
            })
        })
    }

    fn status<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        task_id: &'a str,
    ) -> BoxFuture<'a, AppResult<VideoGenerationStatus>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let endpoint = endpoint(&ctx.endpoint);
            let query_url = format!("{endpoint}/query/video_generation?task_id={task_id}");

            let query_response = http_client()
                .get(&query_url)
                .bearer_auth(api_key)
                .send()
                .await
                .map_err(response::provider_error)?;

            if !query_response.status().is_success() {
                let error_text = response::read_text(query_response).await?;
                return Err(AppError::new("provider_request_failed", error_text));
            }

            let status_response_body: serde_json::Value =
                response::read_json(query_response, response::MAX_CONTROL_JSON_BYTES).await?;
            match parse_status(status_response_body["status"].as_str().unwrap_or_default())? {
                MiniMaxTaskStatus::Success => {
                    if let Some(direct_url) = status_response_body["video_url"]
                        .as_str()
                        .or_else(|| status_response_body["download_url"].as_str())
                    {
                        return Ok(VideoGenerationStatus::Succeeded {
                            video_url: direct_url.to_string(),
                        });
                    }

                    let file_id = status_response_body["file_id"]
                        .as_str()
                        .ok_or_else(|| parse_err("Missing video_url and file_id"))?;
                    let download_url = retrieve_file_url(&endpoint, api_key, file_id).await?;
                    Ok(VideoGenerationStatus::Succeeded {
                        video_url: download_url,
                    })
                }
                MiniMaxTaskStatus::Fail => {
                    let msg = status_response_body["base_resp"]["status_msg"]
                        .as_str()
                        .unwrap_or("MiniMax video generation failed");
                    Ok(VideoGenerationStatus::Failed {
                        error_message: msg.to_string(),
                    })
                }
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
            crate::ai::capabilities::video::materialize(self, ctx, req, cancellation, stage).await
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

fn parse_status(status: &str) -> AppResult<MiniMaxTaskStatus> {
    match status {
        "Success" => Ok(MiniMaxTaskStatus::Success),
        "Fail" => Ok(MiniMaxTaskStatus::Fail),
        "Processing" => Ok(MiniMaxTaskStatus::Processing),
        "Preparing" | "Queueing" => Ok(MiniMaxTaskStatus::Pending),
        _ => Err(AppError::new(
            "invalid_response",
            "MiniMax returned an unknown video task status",
        )),
    }
}

fn parse_err(e: impl std::fmt::Display) -> AppError {
    AppError::new("invalid_response", e.to_string())
}

async fn retrieve_file_url(endpoint: &str, api_key: &str, file_id: &str) -> AppResult<String> {
    let file_url = format!("{endpoint}/files/retrieve?file_id={file_id}");
    let retrieval_response = http_client()
        .get(&file_url)
        .bearer_auth(api_key)
        .send()
        .await
        .map_err(response::provider_error)?;

    let file_response: serde_json::Value =
        response::read_json(retrieval_response, response::MAX_CONTROL_JSON_BYTES).await?;
    file_response["file"]["download_url"]
        .as_str()
        .map(ToString::to_string)
        .ok_or_else(|| parse_err("Missing download_url in MiniMax file retrieval"))
}

#[cfg(test)]
#[path = "tests/video.rs"]
mod tests;
