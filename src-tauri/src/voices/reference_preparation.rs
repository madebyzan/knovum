pub use knovum_media::media::voice_contracts::{
    PrepareVoiceReferenceRequest, PreparedVoiceReference,
};

use tauri::AppHandle;

use crate::foundation::app_error::AppError;

#[tauri::command]
pub async fn prepare_reference(
    app: AppHandle,
    request: PrepareVoiceReferenceRequest,
) -> Result<PreparedVoiceReference, AppError> {
    super::host::get(&app)?
        .prepare_reference(app, request)
        .await
}

#[tauri::command]
pub async fn authorize_reference_source(
    app: AppHandle,
    source_path: String,
) -> Result<String, AppError> {
    super::host::get(&app)?
        .authorize_reference_source(app, source_path)
        .await
}
