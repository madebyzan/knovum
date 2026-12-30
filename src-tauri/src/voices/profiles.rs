use knovum_media::voice_contracts::{
    ArchiveVoiceProfileRequest, DeleteVoiceProfileRequest, RenameVoiceProfileRequest,
    ReviseVoiceProfileRequest, UnarchiveVoiceProfileRequest, VoiceProfileHistory,
};

use crate::{foundation::app_error::AppError, spaces::voice_library};

#[tauri::command]
pub async fn list_profiles(app: tauri::AppHandle) -> Result<Vec<VoiceProfileHistory>, AppError> {
    voice_library::profiles::list_profiles(app).await
}

#[tauri::command]
pub async fn rename_profile(
    app: tauri::AppHandle,
    request: RenameVoiceProfileRequest,
) -> Result<(), AppError> {
    voice_library::profiles::rename_profile(app, request).await
}

#[tauri::command]
pub async fn revise_profile(
    app: tauri::AppHandle,
    request: ReviseVoiceProfileRequest,
) -> Result<(), AppError> {
    voice_library::profiles::revise_profile(app, request).await
}

#[tauri::command]
pub async fn archive_profile(
    app: tauri::AppHandle,
    request: ArchiveVoiceProfileRequest,
) -> Result<(), AppError> {
    voice_library::profiles::archive_profile(app, request).await
}

#[tauri::command]
pub async fn unarchive_profile(
    app: tauri::AppHandle,
    request: UnarchiveVoiceProfileRequest,
) -> Result<(), AppError> {
    voice_library::profiles::unarchive_profile(app, request).await
}

#[tauri::command]
pub async fn delete_profile(
    app: tauri::AppHandle,
    request: DeleteVoiceProfileRequest,
) -> Result<(), AppError> {
    voice_library::profiles::delete_profile(app, request).await
}
