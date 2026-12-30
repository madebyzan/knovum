use crate::{foundation::app_error::AppError, spaces::voice_library};
use knovum_media::{
    speech_voice::VoiceLibraryRevision, voice_contracts::CreateCandidateVoiceRequest,
};

#[tauri::command]
pub async fn create_profile_from_candidate(
    app: tauri::AppHandle,
    request: CreateCandidateVoiceRequest,
) -> Result<VoiceLibraryRevision, AppError> {
    voice_library::creation::create_profile_from_candidate(app, request).await
}
