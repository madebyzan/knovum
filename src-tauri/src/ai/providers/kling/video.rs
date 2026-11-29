use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{GeneratedVideo,ProviderKind,VideoGenerationCapability,VideoGenerationInput,VideoGenerationStageCallback,
        VideoGenerationStatus,VideoGenerationSubmission,VideoModelSpec,VideoTaskInput},
    providers::video_model_catalog,
    transport::{http_client,response,SecurityContext},
};
use crate::foundation::app_error::{AppError,AppResult};

pub struct KlingVideoAdapter;

impl VideoGenerationCapability for KlingVideoAdapter{
    fn model_spec(&self,model:&str)->Option<VideoModelSpec>{video_model_catalog::video(ProviderKind::Kling,model)}
    fn accepts_reference_urls(&self)->bool{false}

    fn submit<'a>(&'a self,ctx:&'a SecurityContext,req:&'a VideoGenerationInput)->BoxFuture<'a,AppResult<VideoGenerationSubmission>>{
        Box::pin(async move{
            let duration=match req.duration_seconds{5=>"5",10=>"10",_=>return Err(AppError::invalid("Kling supports 5 or 10 second videos"))};
            let (action,payload)=match &req.input{
                VideoTaskInput::TextToVideo=>("text2video",serde_json::json!({"model":ctx.model,"prompt":req.prompt,"duration":duration,"aspect_ratio":req.ratio})),
                VideoTaskInput::ImageToVideo{image}=>("image2video",serde_json::json!({"model":ctx.model,"prompt":req.prompt,"duration":duration,"image":image_payload(image)})),
                VideoTaskInput::FirstLastFrame{first_frame,last_frame}=>("image2video",serde_json::json!({"model":ctx.model,"prompt":req.prompt,"duration":duration,
                    "image":image_payload(first_frame),"image_tail":image_payload(last_frame)})),
                VideoTaskInput::ReferenceImages{..}=>return Err(AppError::capability_not_supported(ctx.provider(),"reference-images video generation")),
            };
            let endpoint=ctx.endpoint.trim_end_matches('/');
            let response=http_client().post(format!("{endpoint}/v1/videos/{action}"))
                .bearer_auth(super::auth::bearer_token(ctx.require_api_key()?)?).json(&payload).send().await
                .map_err(response::provider_error)?;
            if !response.status().is_success(){return Err(AppError::new("provider_request_failed",response::read_text(response).await?));}
            let payload:serde_json::Value=response::read_json(response,response::MAX_CONTROL_JSON_BYTES).await?;
            let id=payload["data"]["task_id"].as_str().ok_or_else(||AppError::new("invalid_response","Missing Kling task_id"))?;
            Ok(VideoGenerationSubmission{operation_id:format!("{action}/{id}"),provider:ctx.provider.clone(),model:ctx.model.clone()})
        })
    }

    fn status<'a>(&'a self,ctx:&'a SecurityContext,id:&'a str)->BoxFuture<'a,AppResult<VideoGenerationStatus>>{
        Box::pin(async move{
            let suffix=if id.contains('/') {id.to_owned()} else {format!("text2video/{id}")};
            let endpoint=ctx.endpoint.trim_end_matches('/');
            let response=http_client().get(format!("{endpoint}/v1/videos/{suffix}"))
                .bearer_auth(super::auth::bearer_token(ctx.require_api_key()?)?).send().await
                .map_err(response::provider_error)?.error_for_status().map_err(response::provider_error)?;
            let payload:serde_json::Value=response::read_json(response,response::MAX_CONTROL_JSON_BYTES).await?;
            parse_status(payload["data"]["task_status"].as_str().unwrap_or_default(),&payload)
        })
    }

    fn generate<'a>(&'a self,ctx:&'a SecurityContext,req:&'a VideoGenerationInput,cancellation:&'a CancellationToken,
        stage:VideoGenerationStageCallback<'a>)->BoxFuture<'a,AppResult<GeneratedVideo>>
    {
        Box::pin(async move{crate::ai::capabilities::video::materialize(self,ctx,req,cancellation,stage).await})
    }
}

fn image_payload(image:&str)->String{image.split_once(";base64,").map_or(image,|(_,payload)|payload).to_owned()}

fn parse_status(status:&str,payload:&serde_json::Value)->AppResult<VideoGenerationStatus>{
    match status{
        "succeed"=>Ok(VideoGenerationStatus::Succeeded{video_url:payload["data"]["task_result"]["videos"][0]["url"].as_str()
            .ok_or_else(||AppError::new("invalid_response","No video URL in Kling response"))?.to_owned()}),
        "failed"=>Ok(VideoGenerationStatus::Failed{error_message:payload["data"]["task_status_msg"].as_str()
            .unwrap_or("Kling generation failed").to_owned()}),
        "submitted"=>Ok(VideoGenerationStatus::Pending{progress_pct:None}),
        "processing"=>Ok(VideoGenerationStatus::Processing{progress_pct:None}),
        _=>Err(AppError::new("invalid_response","Kling returned an unknown video task status")),
    }
}

#[cfg(test)]
#[path="tests/video.rs"]
mod tests;
