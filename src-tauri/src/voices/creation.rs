use crate::foundation::app_error::AppError;
use knovum_media::media::{
    speech_voice::VoiceLibraryRevision, voice_contracts::CreateCandidateVoiceRequest,
};

#[tauri::command]
pub async fn create_profile_from_candidate(
    app: tauri::AppHandle,
    request: CreateCandidateVoiceRequest,
) -> Result<VoiceLibraryRevision, AppError> {
    super::host::get(&app)?
        .create_profile_from_candidate(app, request)
        .await
}
