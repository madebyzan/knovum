use tauri::{ipc::Channel, AppHandle};
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;

use super::{
    model_preparation,
    preparation::{self, ResourcePreparationSnapshot, ResourcePreparationTarget},
    preparation_progress::ResourcePreparationProgress,
    verification::RESOURCE_PREPARATION_CANCELLED,
};
use crate::foundation::app_error::AppError;

#[tauri::command]
pub async fn prepare(
    app: AppHandle,
    target: ResourcePreparationTarget,
    job_id: String,
    title: String,
    on_progress: Channel<ResourcePreparationProgress>,
) -> Result<(), AppError> {
    prepare_resources_impl(app, target, job_id, title, on_progress).await
}

async fn prepare_resources_impl(
    app: AppHandle,
    target: ResourcePreparationTarget,
    job_id: String,
    title: String,
    on_progress: Channel<ResourcePreparationProgress>,
) -> Result<(), AppError> {
    if matches!(
        &target,
        ResourcePreparationTarget::Transcription | ResourcePreparationTarget::SpeechAlignment
    ) && target.models().is_none()
    {
        return Err(
            "unsupported_device: compiled speech resources are not available on this platform"
                .into(),
        );
    }
    let request = preparation::begin(&job_id, &title, target.clone())?;
    let (finished_tx, finished_rx) = oneshot::channel();
    tauri::async_runtime::spawn(async move {
        let effective_target = match target {
            ResourcePreparationTarget::Model { model } if !model.is_transcription() => {
                model.preparation()
            }
            other => other,
        };
        let preparation_outcome = match effective_target {
            target @ (ResourcePreparationTarget::Transcription
            | ResourcePreparationTarget::SpeechSynthesis
            | ResourcePreparationTarget::TextEmbedding
            | ResourcePreparationTarget::ImageSegmentation
            | ResourcePreparationTarget::SpeechAlignment
            | ResourcePreparationTarget::SpeechSeparation
            | ResourcePreparationTarget::SpeechDiarization
            | ResourcePreparationTarget::VoiceDesign
            | ResourcePreparationTarget::Model { .. }) => {
                let kinds = target
                    .models()
                    .expect("model preparation targets own a fixed model profile");
                model_preparation::prepare_models_for_request(
                    &app,
                    kinds,
                    request,
                    &CancellationToken::new(),
                    &mut |progress| observe(&on_progress, progress),
                )
                .await
                .map(|_| ())
            }
            ResourcePreparationTarget::MediaImportTools => {
                crate::local_resources::tools::prepare_media_import_tools_for_request(
                    &app,
                    request,
                    &CancellationToken::new(),
                    &mut |progress| observe(&on_progress, progress),
                )
                .await
                .map(|_| ())
            }
        };
        let _ = finished_tx.send(preparation_outcome);
    });
    let outcome = finished_rx
        .await
        .map_err(|_| "Resource preparation task ended unexpectedly")?;
    outcome.map_err(|message| {
        if message == RESOURCE_PREPARATION_CANCELLED {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::LocalResourcePreparationCancelled,
                message,
            )
        } else {
            message.into()
        }
    })?;
    Ok(())
}

#[tauri::command]
pub fn cancel_preparation(job_id: String) -> Result<(), AppError> {
    preparation::cancel(&job_id)?;
    Ok(())
}

#[tauri::command]
pub fn list_preparations() -> Result<Vec<ResourcePreparationSnapshot>, AppError> {
    Ok(preparation::list()?)
}

fn observe(channel: &Channel<ResourcePreparationProgress>, progress: ResourcePreparationProgress) {
    if let Err(error) = channel.send(progress) {
        log::debug!("resource preparation observer disconnected: {error}");
    }
}
