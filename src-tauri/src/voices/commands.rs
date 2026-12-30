use crate::{foundation::app_error::AppError, spaces::voice_library};
use knovum_media::{
    preset_voices::{self, PresetVoice},
    speech_voice::{CreatePresetVoiceRequest, VoiceLibraryRevision},
};

#[tauri::command]
pub async fn list_revisions(app: tauri::AppHandle) -> Result<Vec<VoiceLibraryRevision>, AppError> {
    voice_library::commands::list_revisions(app).await
}

#[tauri::command]
pub async fn create_preset(
    app: tauri::AppHandle,
    request: CreatePresetVoiceRequest,
) -> Result<VoiceLibraryRevision, AppError> {
    voice_library::commands::create_preset(app, request).await
}

#[tauri::command]
pub fn list_presets() -> Vec<PresetVoice> {
    preset_voices::list_presets()
}
