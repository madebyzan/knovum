use futures::future::BoxFuture;
use serde::Deserialize;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{GeneratedVideo, ProviderKind, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission, VideoModelSpec, VideoTaskInput},
    providers::video_model_catalog,
    transport::{endpoint_with_suffix, http_client, response, SecurityContext},
};
use crate::foundation::app_error::{AppError, AppResult};

pub struct DoubaoVideoAdapter;
#[derive(Deserialize)] struct TaskSubmitResponse { id: Option<String>, error: Option<TaskError> }
#[derive(Deserialize)] struct TaskStatusResponse { status: Option<String>, content: Option<TaskContent>, error: Option<TaskError> }
#[derive(Deserialize)] struct TaskContent { video_url: Option<String> }
#[derive(Deserialize)] struct TaskError { message: Option<String> }

impl VideoGenerationCapability for DoubaoVideoAdapter {
    fn model_spec(&self, model: &str) -> Option<VideoModelSpec> {
        video_model_catalog::video(ProviderKind::Doubao, model)
    }
    fn accepts_reference_urls(&self) -> bool { true }

    fn submit<'a>(&'a self, ctx: &'a SecurityContext, req: &'a VideoGenerationInput)
        -> BoxFuture<'a, AppResult<VideoGenerationSubmission>>
    {
        Box::pin(async move {
            let endpoint = endpoint_with_suffix(&ctx.endpoint, "/api/v3");
            let mut content = vec![serde_json::json!({"type":"text","text":req.prompt})];
            match &req.input {
                VideoTaskInput::TextToVideo => {}
                VideoTaskInput::ImageToVideo { image } => content.push(image_content(image,"first_frame")),
                VideoTaskInput::FirstLastFrame { first_frame,last_frame } => {
                    content.push(image_content(first_frame,"first_frame"));
                    content.push(image_content(last_frame,"last_frame"));
                }
                VideoTaskInput::ReferenceImages { images } => {
                    content.extend(images.iter().map(|image| image_content(image,"reference_image")));
                }
            }
            let response = http_client().post(format!("{endpoint}/contents/generations/tasks"))
                .bearer_auth(ctx.require_api_key()?)
                .json(&serde_json::json!({
                    "model": ctx.model,
                    "content": content,
                    "ratio": if matches!(
                        &req.input,
                        VideoTaskInput::ImageToVideo { .. } | VideoTaskInput::FirstLastFrame { .. }
                    ) {
                        "adaptive"
                    } else {
                        req.ratio.as_str()
                    },
                    "duration": req.duration_seconds,
                }))
                .send().await.map_err(response::provider_error)?.error_for_status()
                .map_err(response::provider_error)?;
            let submission: TaskSubmitResponse = response::read_json(response,response::MAX_CONTROL_JSON_BYTES).await?;
            if let Some(error)=submission.error {
                return Err(AppError::new("provider_request_failed",error.message.unwrap_or_else(||"Task submission failed".into())));
            }
            Ok(VideoGenerationSubmission {
                operation_id: submission.id.ok_or_else(||AppError::new("invalid_response","Doubao returned no task ID"))?,
                provider:ctx.provider.clone(), model:ctx.model.clone()
            })
        })
    }

    fn status<'a>(&'a self,ctx:&'a SecurityContext,task_id:&'a str)
        -> BoxFuture<'a,AppResult<VideoGenerationStatus>>
    {
        Box::pin(async move {
            let endpoint=endpoint_with_suffix(&ctx.endpoint,"/api/v3");
            let response=http_client().get(format!("{endpoint}/contents/generations/tasks/{task_id}"))
                .bearer_auth(ctx.require_api_key()?).send().await.map_err(response::provider_error)?
                .error_for_status().map_err(response::provider_error)?;
            let status:TaskStatusResponse=response::read_json(response,response::MAX_CONTROL_JSON_BYTES).await?;
            if let Some(error)=status.error {
                return Ok(VideoGenerationStatus::Failed{error_message:error.message.unwrap_or_else(||"Doubao task failed".into())});
            }
            match status.status.as_deref() {
                Some("SUCCEEDED") => Ok(VideoGenerationStatus::Succeeded{video_url:status.content.and_then(|v|v.video_url)
                    .ok_or_else(||AppError::new("invalid_response","Doubao returned no video URL"))?}),
                Some("QUEUED"|"PENDING")=>Ok(VideoGenerationStatus::Pending{progress_pct:None}),
                Some("RUNNING"|"PROCESSING")=>Ok(VideoGenerationStatus::Processing{progress_pct:None}),
                other=>Ok(VideoGenerationStatus::Failed{error_message:format!("Doubao task terminated: {}",other.unwrap_or("UNKNOWN"))}),
            }
        })
    }

    fn generate<'a>(&'a self,ctx:&'a SecurityContext,req:&'a VideoGenerationInput,cancellation:&'a CancellationToken,
        stage:VideoGenerationStageCallback<'a>)->BoxFuture<'a,AppResult<GeneratedVideo>>
    {
        Box::pin(async move { crate::ai::capabilities::video::materialize(self,ctx,req,cancellation,stage).await })
    }
}

fn image_content(url:&str,role:&str)->serde_json::Value {
    serde_json::json!({"type":"image_url","role":role,"image_url":{"url":url}})
}
