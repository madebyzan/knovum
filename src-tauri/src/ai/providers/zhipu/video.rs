use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{
        GeneratedVideo, VideoAspectRatio, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission,
        VideoTaskInput,
    },
    transport::{endpoint_with_suffix, http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct ZhipuVideoAdapter;

impl VideoGenerationCapability for ZhipuVideoAdapter {
    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>> {
        Box::pin(async move {
            let api_key = ctx.require_api_key()?;
            let model = ctx.model.as_str();
            let payload = build_request(model, req)?;

            let endpoint = endpoint_with_suffix(&ctx.endpoint, "/api/paas/v4");
            let submit_url = format!("{endpoint}/videos/generations");
            let client = http_client();

            let submission_response = client
                .post(&submit_url)
                .bearer_auth(api_key)
                .json(&payload)
                .send()
                .await
                .map_err(|e| {
                    AppError::new(
                        crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                        e.to_string(),
                    )
                })?;

            if !submission_response.status().is_success() {
                let error_text = response::read_text(submission_response).await?;
                return Err(AppError::new(
                    crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    error_text,
                ));
            }

            let init_val: serde_json::Value =
                response::read_json(submission_response, response::MAX_CONTROL_JSON_BYTES).await?;

            let task_id = init_val["id"]
                .as_str()
                .ok_or_else(|| {
                    AppError::new(
                        crate::foundation::app_error::AppErrorCode::InvalidResponse,
                        "Missing Zhipu task ID",
                    )
                })?
                .to_string();

            Ok(VideoGenerationSubmission {
                operation_id: task_id,
                provider: "zhipu".to_string(),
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
            let endpoint = endpoint_with_suffix(&ctx.endpoint, "/api/paas/v4");
            let client = http_client();
            let query_url = format!("{endpoint}/async-result/{task_id}");

            let query_response = client
                .get(&query_url)
                .bearer_auth(api_key)
                .send()
                .await
                .map_err(|e| {
                    AppError::new(
                        crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                        e.to_string(),
                    )
                })?;

            if !query_response.status().is_success() {
                let error_text = response::read_text(query_response).await?;
                return Err(AppError::new(
                    crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
                    error_text,
                ));
            }

            let val: serde_json::Value =
                response::read_json(query_response, response::MAX_CONTROL_JSON_BYTES).await?;

            let status = val["task_status"].as_str().unwrap_or_default();
            parse_status(status, &val)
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

fn build_request(model: &str, req: &VideoGenerationInput) -> AppResult<serde_json::Value> {
    let mut payload = serde_json::json!({
        "model": model,
        "prompt": req.prompt,
    });
    // CogVideoX reads `image_url` as one string for image-to-video and
    // as an array of exactly two for a pinned first and last frame.
    match &req.task {
        VideoTaskInput::TextToVideo => {}
        VideoTaskInput::ImageToVideo { first_frame } => {
            payload["image_url"] = serde_json::json!(first_frame.as_location());
        }
        VideoTaskInput::FirstLastFrame {
            first_frame,
            last_frame,
        } => {
            payload["image_url"] =
                serde_json::json!([first_frame.as_location(), last_frame.as_location()]);
        }
        refused => {
            return Err(AppError::capability_not_supported(
                model,
                refused.mode().label(),
            ));
        }
    }
    payload["size"] = serde_json::json!(size_for_ratio(req.aspect_ratio));
    if model.starts_with("cogvideox-3") {
        payload["duration"] = serde_json::json!(req.duration_seconds);
    }
    Ok(payload)
}

fn size_for_ratio(ratio: VideoAspectRatio) -> &'static str {
    match ratio {
        VideoAspectRatio::Widescreen => "1280x720",
        VideoAspectRatio::Vertical => "720x1280",
        VideoAspectRatio::Square => "1024x1024",
    }
}

fn parse_status(status: &str, payload: &serde_json::Value) -> AppResult<VideoGenerationStatus> {
    match status {
        "SUCCESS" => {
            let video_url = payload["video_result"][0]["url"]
                .as_str()
                .ok_or_else(|| {
                    AppError::new(
                        crate::foundation::app_error::AppErrorCode::InvalidResponse,
                        "Missing video URL",
                    )
                })?
                .to_string();
            Ok(VideoGenerationStatus::Succeeded { video_url })
        }
        "FAIL" => Ok(VideoGenerationStatus::Failed {
            error_message: "Zhipu video generation failed".to_string(),
        }),
        "PROCESSING" => Ok(VideoGenerationStatus::Processing { progress_pct: None }),
        _ => Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidResponse,
            "Zhipu returned an unknown video task status",
        )),
    }
}

#[cfg(test)]
#[path = "tests/video.rs"]
mod tests;
