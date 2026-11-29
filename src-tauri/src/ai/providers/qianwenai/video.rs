use futures::future::BoxFuture;
use serde::{Deserialize,Serialize};
use tokio_util::sync::CancellationToken;

use super::api_root;
use crate::ai::{
    contracts::{GeneratedVideo,ProviderKind,VideoGenerationCapability,VideoGenerationInput,VideoGenerationStageCallback,
        VideoGenerationStatus,VideoGenerationSubmission,VideoModelSpec,VideoTaskInput},
    providers::video_model_catalog,
    transport::{http_client,response,SecurityContext},
};
use crate::foundation::app_error::{AppError,AppResult};

pub struct QianwenAiVideoAdapter;
#[derive(Serialize)] struct VideoSynthesisPayload<'a>{model:&'a str,input:VideoInput<'a>,parameters:VideoParameters<'a>}
#[derive(Serialize)] struct VideoInput<'a>{prompt:&'a str,#[serde(skip_serializing_if="Vec::is_empty")]media:Vec<VideoMediaReference<'a>>}
#[derive(Serialize)] struct VideoMediaReference<'a>{#[serde(rename="type")]kind:&'static str,url:&'a str}
#[derive(Serialize)] struct VideoParameters<'a>{resolution:&'static str,ratio:&'a str,duration:u8,prompt_extend:bool,watermark:bool}
#[derive(Deserialize)] struct VideoEnvelope{output:Option<VideoTaskOutput>,code:Option<String>,message:Option<String>}
#[derive(Deserialize)] struct VideoTaskOutput{task_id:String,task_status:String,video_url:Option<String>,code:Option<String>,message:Option<String>}

impl VideoGenerationCapability for QianwenAiVideoAdapter{
    fn model_spec(&self,model:&str)->Option<VideoModelSpec>{video_model_catalog::video(ProviderKind::QianwenAi,model)}
    fn accepts_reference_urls(&self)->bool{true}

    fn submit<'a>(&'a self,ctx:&'a SecurityContext,req:&'a VideoGenerationInput)->BoxFuture<'a,AppResult<VideoGenerationSubmission>>{
        Box::pin(async move{
            let root=api_root(&ctx.endpoint);
            let payload=build_video_payload(&ctx.model,&req.prompt,&req.ratio,req.duration_seconds,&req.input);
            let response=http_client().post(format!("{root}/services/aigc/video-generation/video-synthesis"))
                .bearer_auth(ctx.require_api_key()?).header("X-DashScope-Async","enable").json(&payload)
                .send().await.map_err(response::provider_error)?;
            let output=decode_video_envelope(response).await?;
            Ok(VideoGenerationSubmission{operation_id:output.task_id,provider:ctx.provider.clone(),model:ctx.model.clone()})
        })
    }

    fn status<'a>(&'a self,ctx:&'a SecurityContext,id:&'a str)->BoxFuture<'a,AppResult<VideoGenerationStatus>>{
        Box::pin(async move{
            let root=api_root(&ctx.endpoint);
            let response=http_client().get(format!("{root}/tasks/{id}")).bearer_auth(ctx.require_api_key()?)
                .send().await.map_err(response::provider_error)?;
            parse_status(decode_video_envelope(response).await?)
        })
    }

    fn generate<'a>(&'a self,ctx:&'a SecurityContext,req:&'a VideoGenerationInput,cancellation:&'a CancellationToken,
        stage:VideoGenerationStageCallback<'a>)->BoxFuture<'a,AppResult<GeneratedVideo>>
    {
        Box::pin(async move{crate::ai::capabilities::video::materialize(self,ctx,req,cancellation,stage).await})
    }
}

fn build_video_payload<'a>(model:&'a str,prompt:&'a str,ratio:&'a str,duration:u8,input:&'a VideoTaskInput)->VideoSynthesisPayload<'a>{
    let ratio = if model.starts_with("wan3.0-video")
        && matches!(input, VideoTaskInput::ImageToVideo { .. } | VideoTaskInput::FirstLastFrame { .. })
    {
        "adaptive"
    } else {
        ratio
    };
    let media=match input{
        VideoTaskInput::TextToVideo=>Vec::new(),
        VideoTaskInput::ImageToVideo{image}=>vec![VideoMediaReference{kind:"first_frame",url:image}],
        VideoTaskInput::FirstLastFrame{first_frame,last_frame}=>vec![
            VideoMediaReference{kind:"first_frame",url:first_frame},VideoMediaReference{kind:"last_frame",url:last_frame}],
        VideoTaskInput::ReferenceImages{images}=>images.iter().map(|url|VideoMediaReference{kind:"reference_image",url}).collect(),
    };
    VideoSynthesisPayload{model,input:VideoInput{prompt,media},parameters:VideoParameters{resolution:"720P",ratio,duration,prompt_extend:true,watermark:false}}
}

async fn decode_video_envelope(raw:reqwest::Response)->AppResult<VideoTaskOutput>{
    let status=raw.status();
    let envelope:VideoEnvelope=response::read_json(raw,response::MAX_CONTROL_JSON_BYTES).await?;
    if !status.is_success(){return Err(api_error(envelope.code,envelope.message));}
    envelope.output.ok_or_else(||api_error(envelope.code,envelope.message))
}

fn parse_status(output:VideoTaskOutput)->AppResult<VideoGenerationStatus>{
    match output.task_status.as_str(){
        "SUCCEEDED"=>Ok(VideoGenerationStatus::Succeeded{video_url:output.video_url.ok_or_else(||AppError::new("empty_response","Qianwen returned no video URL"))?}),
        "PENDING"=>Ok(VideoGenerationStatus::Pending{progress_pct:None}),
        "RUNNING"=>Ok(VideoGenerationStatus::Processing{progress_pct:None}),
        _=>{let error=api_error(output.code,output.message);Ok(VideoGenerationStatus::Failed{error_message:error.to_string()})}
    }
}

fn api_error(code:Option<String>,message:Option<String>)->AppError{
    AppError::new("provider_request_failed",format!("Qianwen AI video generation failed: {} - {}",
        code.as_deref().unwrap_or("unknown"),message.as_deref().unwrap_or("request failed")))
}

#[cfg(test)]
#[path="tests/video.rs"]
mod tests;
