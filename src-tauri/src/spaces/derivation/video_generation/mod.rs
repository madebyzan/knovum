use crate::foundation::app_error::AppError;
mod completion;
mod preparation;
mod prompt;
pub(crate) mod provenance;
#[cfg(test)]
mod tests;
mod validation;

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{ipc::Channel, AppHandle};

use crate::spaces::derivation::source_inputs::SourceInput;
use knovum_ai::{
    capabilities::video::{self, VideoGenerationRequest},
    contracts::{
        ExecutionCapability, ExecutionSource, GeneratedVideo, TaskExecutionTarget,
        TaskTargetSelection, VideoAspectRatio, VideoInputMode,
    },
    settings,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GenerateVideoRequest {
    id: String,
    space_id: String,
    output_node_id: String,
    inputs: Vec<SourceInput>,
    prompt: String,
    /// What the model generates from: a prompt, a first frame, both ends of the
    /// clip, or a set of reference images.
    input_mode: VideoInputMode,
    aspect_ratio: VideoAspectRatio,
    duration_seconds: u16,
    #[serde(default)]
    resolution: Option<String>,
    #[serde(default)]
    audio: Option<bool>,
    target: TaskTargetSelection,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoOutput {
    node_id: String,
    data: Value,
}

pub(super) async fn generate_for_action(
    authority: crate::spaces::derivation::contracts::ExecutionAuthority,
    app: AppHandle,
    request: GenerateVideoRequest,
    stages: Channel<String>,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<VideoOutput, AppError> {
    let pool = crate::spaces::db::pool(&app).await?;
    authority.require_active(pool).await?;
    let target = crate::spaces::ai_policy::resolve_task(
        &app,
        pool,
        &request.space_id,
        request.target.clone(),
        ExecutionCapability::VideoGeneration,
    )
    .await?;
    execute(&app, &request, &target, stages, cancellation, &authority).await
}

async fn execute(
    app: &AppHandle,
    request: &GenerateVideoRequest,
    target: &TaskExecutionTarget,
    stages: Channel<String>,
    cancellation: &tokio_util::sync::CancellationToken,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
) -> Result<VideoOutput, AppError> {
    let prepared = match preparation::start(app, request, target, authority).await {
        Ok(prepared) => prepared,
        Err(error) => {
            let settlement = super::failure::fail_pending(app, &request.output_node_id).await;
            return Err(super::failure::with_settlement(error.into(), settlement));
        }
    };
    let generated = match prepared.delivery {
        preparation::Delivery::Model {
            target: model,
            task,
        } => video::generate(
            VideoGenerationRequest {
                target: model,
                prompt: prepared.provider_prompt,
                aspect_ratio: request.aspect_ratio,
                duration_seconds: request.duration_seconds,
                resolution: request.resolution.clone(),
                audio: request.audio,
                task,
            },
            cancellation,
            move |stage| stages.send(stage.into()).map_err(|error| error.to_string()),
        )
        .await
        .map(VideoContent::from),
        preparation::Delivery::Agent {
            runtime_kind,
            task,
            _files,
        } => {
            super::stage(&stages, "generatingVideo")?;
            let frames = task.media().into_iter().cloned().collect::<Vec<PathBuf>>();
            let instruction = agent_instruction(
                task.mode(),
                frames.len(),
                request,
                &prepared.provider_prompt,
            );
            let policy = settings::external_agent_policy(&crate::ai::runtime(app), &runtime_kind)?;
            crate::external_agents::task::artifact(
                app,
                crate::external_agents::task::ArtifactTaskRequest {
                    kind: runtime_kind.clone(),
                    policy,
                    instruction,
                    sources: frames,
                    format: crate::external_agents::task::ArtifactFormat::Mp4,
                },
                cancellation.clone(),
                Some(crate::spaces::runs::live_activity::progress_callback(
                    request.id.clone(),
                )),
            )
            .await
            .map(|bytes| VideoContent {
                bytes,
                execution_source: ExecutionSource::Agent { runtime_kind },
                operation_id: None,
            })
        }
    };
    let generated = match generated {
        Ok(value) => value,
        Err(error) => {
            let settlement = super::failure::fail_message(app, &request.id, &error.message).await;
            return Err(super::failure::with_settlement(error, settlement));
        }
    };
    if let Err(error) = tokio::fs::write(&prepared.path, &generated.bytes).await {
        let message = error.to_string();
        return Err(fail_output(app, &request.id, &prepared.path, message.into()).await);
    }
    let completion = async {
        validation::validate(app, &prepared.path, cancellation).await?;
        completion::complete(
            app,
            request,
            &prepared.path,
            generated,
            authority,
            cancellation,
        )
        .await
    }
    .await;
    match completion {
        Ok(output) => Ok(output),
        Err(error) => Err(fail_output(app, &request.id, &prepared.path, error).await),
    }
}

/// An external Agent reads the frames from disk, so the instruction names what
/// each attached file is instead of leaving the order to guess.
fn agent_instruction(
    mode: VideoInputMode,
    frames: usize,
    request: &GenerateVideoRequest,
    direction: &str,
) -> String {
    let attached = match mode {
        VideoInputMode::TextToVideo => String::new(),
        VideoInputMode::ImageToVideo => "The attached image is the first frame.\n".to_owned(),
        VideoInputMode::FirstLastFrame => {
            "The first attached image is the first frame and the second is the last frame.\n"
                .to_owned()
        }
        VideoInputMode::ReferenceImages => {
            format!("The {frames} attached images are references, not frames.\n")
        }
    };
    format!(
        "Produce an MP4 video, requested duration {} seconds and ratio {}, using your own tools/Skills.\n{attached}{direction}",
        request.duration_seconds,
        request.aspect_ratio.as_str(),
    )
}

pub(super) struct VideoContent {
    bytes: Vec<u8>,
    execution_source: ExecutionSource,
    operation_id: Option<String>,
}
impl From<GeneratedVideo> for VideoContent {
    fn from(value: GeneratedVideo) -> Self {
        Self {
            bytes: value.bytes,
            execution_source: ExecutionSource::Model {
                provider: value.provider,
                model: value.model,
            },
            operation_id: Some(value.operation_id),
        }
    }
}

async fn fail_output(
    app: &AppHandle,
    derivation_id: &str,
    path: &str,
    mut primary: AppError,
) -> AppError {
    if let Err(cleanup) = super::video_output::discard(app, path).await {
        primary.message = format!(
            "{}; derived video cleanup also failed: {cleanup}",
            primary.message
        );
    }
    let settlement = super::failure::fail_message(app, derivation_id, &primary.message).await;
    super::failure::with_settlement(primary, settlement)
}
