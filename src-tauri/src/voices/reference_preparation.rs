use knovum_media::voice_contracts::{PrepareVoiceReferenceRequest, PreparedVoiceReference};
use tauri::AppHandle;

use crate::{foundation::app_error::AppError, spaces::voice_library};

#[tauri::command]
pub async fn prepare_reference(
    app: AppHandle,
    request: PrepareVoiceReferenceRequest,
) -> Result<PreparedVoiceReference, AppError> {
    voice_library::reference_preparation::prepare_reference(app, request).await
}

#[tauri::command]
pub async fn authorize_reference_source(
    app: AppHandle,
    source_path: String,
) -> Result<String, AppError> {
    voice_library::reference_preparation::authorize_reference_source(app, source_path).await
}
