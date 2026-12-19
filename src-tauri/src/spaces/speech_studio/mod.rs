pub(crate) mod asset_publication;
pub(crate) mod audio_format;
mod book_assets;
pub(crate) mod book_import;
pub(crate) mod cancellation;
pub(crate) mod commands;
pub(crate) mod contracts;
pub(crate) mod delivery_instruction;
pub(crate) mod execution;
mod generation_attempt;
mod media_source;
pub(in crate::spaces) mod output_reservation;
pub(crate) mod preset_voices;
pub(crate) mod project_config;
mod project_publication;
pub(crate) mod project_snapshot;
pub(crate) mod project_source;
pub(crate) mod publication;
mod recovery;
pub(crate) mod repository;
pub(crate) mod revisions;
pub(crate) mod run_execution;
mod run_start;
pub(in crate::spaces) mod runtime_identity;
pub(crate) mod source_separation;
mod steps;
pub(crate) mod subtitle_import;
#[cfg(test)]
mod tests;
pub(crate) mod text;
pub(crate) mod translation;
pub(crate) mod video_config;
pub(crate) mod video_delivery;
mod video_publication;
pub(crate) mod voice_assets;
pub(crate) mod voice_candidates;
pub(crate) mod voice_reference_validation;

pub(crate) async fn rollback_expired_attempt(
    conn: &mut sqlx::SqliteConnection,
    attempt_id: &str,
    retry: bool,
    now: i64,
) -> Result<(), String> {
    recovery::rollback_expired_attempt(conn, attempt_id, retry, now).await
}

pub(crate) async fn reconcile_interrupted(app: &tauri::AppHandle) -> Result<(), String> {
    source_separation::cleanup_stale_workspaces(app)?;
    recovery::reconcile_interrupted(app).await
}
