use crate::foundation::app_error::AppError;
use knovum_media::media::voice_contracts::{DraftVoiceCandidateRequest, VoiceCandidate};

#[tauri::command]
pub async fn draft_candidate(
    app: tauri::AppHandle,
    request: DraftVoiceCandidateRequest,
) -> Result<serde_json::Value, AppError> {
    super::host::get(&app)?.draft_candidate(app, request).await
}

#[tauri::command]
pub async fn get_candidate(
    app: tauri::AppHandle,
    candidate_id: String,
) -> Result<VoiceCandidate, AppError> {
    super::host::get(&app)?
        .get_candidate(app, candidate_id)
        .await
}

#[tauri::command]
pub async fn list_candidates(app: tauri::AppHandle) -> Result<Vec<VoiceCandidate>, AppError> {
    super::host::get(&app)?.list_candidates(app).await
}

#[tauri::command]
pub async fn get_active_candidate_run(
    app: tauri::AppHandle,
) -> Result<Option<serde_json::Value>, AppError> {
    super::host::get(&app)?.get_active_candidate_run(app).await
}

#[tauri::command]
pub async fn mark_candidate_auditioned(
    app: tauri::AppHandle,
    candidate_id: String,
) -> Result<VoiceCandidate, AppError> {
    super::host::get(&app)?
        .mark_candidate_auditioned(app, candidate_id)
        .await
}

#[tauri::command]
pub async fn discard_candidate(
    app: tauri::AppHandle,
    candidate_id: String,
) -> Result<(), AppError> {
    super::host::get(&app)?
        .discard_candidate(app, candidate_id)
        .await
}
