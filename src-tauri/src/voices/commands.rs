use crate::foundation::app_error::AppError;
use crate::spaces::speech_studio::{
    commands as speech_commands,
    contracts::{CreatePresetVoiceRequest, VoiceLibraryRevision},
    preset_voices::{self, PresetVoice},
};

#[tauri::command]
pub async fn list_revisions(
    app: tauri::AppHandle,
) -> Result<Vec<VoiceLibraryRevision>, AppError> {
    speech_commands::list_revisions(app).await
}

#[tauri::command]
pub async fn create_preset(
    app: tauri::AppHandle,
    request: CreatePresetVoiceRequest,
) -> Result<VoiceLibraryRevision, AppError> {
    speech_commands::create_preset(app, request).await
}

#[tauri::command]
pub fn list_presets() -> Vec<PresetVoice> {
    preset_voices::list_presets()
}
