use futures::future::BoxFuture;
use serde::Deserialize;
use serde_json::json;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{GeneratedVideo, ProviderKind, VideoGenerationCapability, VideoGenerationInput,
        VideoGenerationStageCallback, VideoGenerationStatus, VideoGenerationSubmission, VideoModelSpec, VideoTaskInput},
    providers::video_model_catalog,
    transport::{http_client,response,SecurityContext},
};
use crate::foundation::app_error::{AppError,AppResult};

pub struct GrokVideoAdapter;
#[derive(Deserialize)] struct SubmissionResponse { request_id:String }
#[derive(Deserialize)] struct JobStatusResponse { status:String, #[serde(default)] video:Option<VideoPayload>, #[serde(default)] error:Option<JobError> }
#[derive(Deserialize)] struct VideoPayload { url:String }
#[derive(Deserialize)] struct JobError { #[serde(default)] message:Option<String> }

impl VideoGenerationCapability for GrokVideoAdapter {
    fn model_spec(&self,model:&str)->Option<VideoModelSpec>{ video_model_catalog::video(ProviderKind::Grok,model) }
    fn accepts_reference_urls(&self)->bool{ true }

    fn submit<'a>(&'a self,ctx:&'a SecurityContext,req:&'a VideoGenerationInput)->BoxFuture<'a,AppResult<VideoGenerationSubmission>>{
        Box::pin(async move{
            let mut body=json!({"model":ctx.model,"prompt":req.prompt,"duration":req.duration_seconds});
            match &req.input{
                VideoTaskInput::TextToVideo=>body["aspect_ratio"]=json!(req.ratio),
                VideoTaskInput::ImageToVideo{image}=>body["image"]=json!({"url":image}),
                VideoTaskInput::FirstLastFrame{first_frame,last_frame}=>{
                    body["image"]=json!({"url":first_frame});
                    body["last_frame"]=json!({"url":last_frame});
                }
                VideoTaskInput::ReferenceImages{images}=>{
                    body["aspect_ratio"]=json!(req.ratio);
                    body["reference_images"]=json!(images.iter().map(|url|json!({"url":url})).collect::<Vec<_>>());
                }
            }
            let endpoint=ctx.endpoint.trim_end_matches('/');
            let response=http_client().post(format!("{endpoint}/videos/generations")).bearer_auth(ctx.require_api_key()?)
                .json(&body).send().await.map_err(response::provider_error)?.error_for_status().map_err(response::provider_error)?;
            let submission:SubmissionResponse=response::read_json(response,response::MAX_CONTROL_JSON_BYTES).await?;
            Ok(VideoGenerationSubmission{operation_id:submission.request_id,provider:ctx.provider.clone(),model:ctx.model.clone()})
        })
    }

    fn status<'a>(&'a self,ctx:&'a SecurityContext,id:&'a str)->BoxFuture<'a,AppResult<VideoGenerationStatus>>{
        Box::pin(async move{
            let endpoint=ctx.endpoint.trim_end_matches('/');
            let response=http_client().get(format!("{endpoint}/videos/{id}")).bearer_auth(ctx.require_api_key()?)
                .send().await.map_err(response::provider_error)?.error_for_status().map_err(response::provider_error)?;
            parse_status(response::read_json(response,response::MAX_CONTROL_JSON_BYTES).await?)
        })
    }

    fn generate<'a>(&'a self,ctx:&'a SecurityContext,req:&'a VideoGenerationInput,cancellation:&'a CancellationToken,
        stage:VideoGenerationStageCallback<'a>)->BoxFuture<'a,AppResult<GeneratedVideo>>
    {
        Box::pin(async move{crate::ai::capabilities::video::materialize(self,ctx,req,cancellation,stage).await})
    }
}

fn parse_status(job:JobStatusResponse)->AppResult<VideoGenerationStatus>{
    match job.status.as_str(){
        "pending"=>Ok(VideoGenerationStatus::Pending{progress_pct:None}),
        "done"=>Ok(VideoGenerationStatus::Succeeded{video_url:job.video.ok_or_else(||AppError::new("invalid_response","Grok video job finished without a URL"))?.url}),
        "failed"|"expired"=>Ok(VideoGenerationStatus::Failed{error_message:job.error.and_then(|e|e.message).unwrap_or_else(||"Grok video generation failed".into())}),
        other=>Err(AppError::new("invalid_response",format!("Grok returned an unknown video status: {other}"))),
    }
}

#[cfg(test)]
#[path="tests/video.rs"]
mod tests;
