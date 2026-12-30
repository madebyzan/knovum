use crate::{
    foundation::app_error::AppError,
    spaces::{
        runs::RunObservation, speech_studio::voice_candidates::commands as candidate_commands,
    },
};
use knovum_media::voice_contracts::{DraftVoiceCandidateRequest, VoiceCandidate};

#[tauri::command]
pub async fn draft_candidate(
    app: tauri::AppHandle,
    request: DraftVoiceCandidateRequest,
) -> Result<RunObservation, AppError> {
    candidate_commands::draft_candidate(app, request).await
}

#[tauri::command]
pub async fn get_candidate(
    app: tauri::AppHandle,
    candidate_id: String,
) -> Result<VoiceCandidate, AppError> {
    candidate_commands::get_candidate(app, candidate_id).await
}

#[tauri::command]
pub async fn list_candidates(app: tauri::AppHandle) -> Result<Vec<VoiceCandidate>, AppError> {
    candidate_commands::list_candidates(app).await
}

#[tauri::command]
pub async fn get_active_candidate_run(
    app: tauri::AppHandle,
) -> Result<Option<RunObservation>, AppError> {
    candidate_commands::get_active_candidate_run(app).await
}

#[tauri::command]
pub async fn mark_candidate_auditioned(
    app: tauri::AppHandle,
    candidate_id: String,
) -> Result<VoiceCandidate, AppError> {
    candidate_commands::mark_candidate_auditioned(app, candidate_id).await
}

#[tauri::command]
pub async fn discard_candidate(
    app: tauri::AppHandle,
    candidate_id: String,
) -> Result<(), AppError> {
    candidate_commands::discard_candidate(app, candidate_id).await
}
