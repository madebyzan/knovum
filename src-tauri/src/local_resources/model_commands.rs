use knovum_foundation_core::app_error::AppError;
use knovum_local_resources::model_catalog::LocalModelId;
use tauri::AppHandle;

use crate::foundation::tauri_paths::{OwnedTauriAppPaths, TauriSettingsStore};

#[tauri::command]
pub async fn remove_model(app: AppHandle, model: LocalModelId) -> Result<(), AppError> {
    let settings = TauriSettingsStore::settings(&app);
    knovum_local_resources::remove_model(OwnedTauriAppPaths::shared(&app), &settings, model).await
}
