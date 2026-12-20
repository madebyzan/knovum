use knovum_foundation::app_error::AppError;
use knovum_local_resources::{
    preparation::{self, ResourcePreparationSnapshot, ResourcePreparationTarget},
    preparation_progress::ResourcePreparationProgress,
};
use tauri::{ipc::Channel, AppHandle};

use crate::foundation::tauri_paths::OwnedTauriAppPaths;

#[tauri::command]
pub async fn prepare_resource(
    app: AppHandle,
    target: ResourcePreparationTarget,
    job_id: String,
    title: String,
    on_progress: Channel<ResourcePreparationProgress>,
) -> Result<(), AppError> {
    knovum_local_resources::prepare_resource(
        OwnedTauriAppPaths::shared(&app),
        target,
        job_id,
        title,
        move |progress| observe(&on_progress, progress),
    )
    .await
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
