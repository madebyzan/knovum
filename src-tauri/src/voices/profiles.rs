#[cfg(any(test, feature = "contract-codegen"))]
pub use crate::media::voice_contracts::VoiceRevision;
pub use crate::media::voice_contracts::{
    ArchiveVoiceProfileRequest, DeleteVoiceProfileRequest, RenameVoiceProfileRequest,
    ReviseVoiceProfileRequest, UnarchiveVoiceProfileRequest, VoiceProfileHistory,
};

use crate::foundation::app_error::AppError;

#[tauri::command]
pub async fn list_profiles(app: tauri::AppHandle) -> Result<Vec<VoiceProfileHistory>, AppError> {
    super::host::get(&app)?.list_profiles(app).await
}

#[tauri::command]
pub async fn rename_profile(
    app: tauri::AppHandle,
    request: RenameVoiceProfileRequest,
) -> Result<(), AppError> {
    super::host::get(&app)?.rename_profile(app, request).await
}

#[tauri::command]
pub async fn revise_profile(
    app: tauri::AppHandle,
    request: ReviseVoiceProfileRequest,
) -> Result<(), AppError> {
    super::host::get(&app)?.revise_profile(app, request).await
}

#[tauri::command]
pub async fn archive_profile(
    app: tauri::AppHandle,
    request: ArchiveVoiceProfileRequest,
) -> Result<(), AppError> {
    super::host::get(&app)?.archive_profile(app, request).await
}

#[tauri::command]
pub async fn unarchive_profile(
    app: tauri::AppHandle,
    request: UnarchiveVoiceProfileRequest,
) -> Result<(), AppError> {
    super::host::get(&app)?
        .unarchive_profile(app, request)
        .await
}

#[tauri::command]
pub async fn delete_profile(
    app: tauri::AppHandle,
    request: DeleteVoiceProfileRequest,
) -> Result<(), AppError> {
    super::host::get(&app)?.delete_profile(app, request).await
}
