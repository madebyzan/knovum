use std::{future::Future, path::PathBuf, pin::Pin, sync::Arc};

use tauri::{ipc::Channel, AppHandle, Manager};

use crate::{
    foundation::app_error::AppError,
    media::{
        speech_voice::{
            CreatePresetVoiceRequest, PreviewVoiceRequest, SpeechAudioOutput,
            SpeechGenerationProgress, SpeechPreviewAudioChunk, VoiceLibraryRevision,
        },
        voice_contracts::{
            ArchiveVoiceProfileRequest, CreateCandidateVoiceRequest, DeleteVoiceProfileRequest,
            DraftVoiceCandidateRequest, PrepareVoiceReferenceRequest, PreparedVoiceReference,
            RenameVoiceProfileRequest, ReviseVoiceProfileRequest, UnarchiveVoiceProfileRequest,
            VoiceCandidate, VoiceProfileHistory,
        },
    },
};

pub(crate) type BoxFuture<T> = Pin<Box<dyn Future<Output = T> + Send>>;

pub(crate) trait VoicesHost: Send + Sync + 'static {
    fn list_revisions(
        &self,
        app: AppHandle,
    ) -> BoxFuture<Result<Vec<VoiceLibraryRevision>, AppError>>;
    fn create_preset(
        &self,
        app: AppHandle,
        request: CreatePresetVoiceRequest,
    ) -> BoxFuture<Result<VoiceLibraryRevision, AppError>>;
    fn preview(
        &self,
        app: AppHandle,
        request: PreviewVoiceRequest,
        on_progress: Channel<SpeechGenerationProgress>,
        on_audio_chunk: Channel<SpeechPreviewAudioChunk>,
    ) -> BoxFuture<Result<SpeechAudioOutput, AppError>>;
    fn discard_preview(&self, app: AppHandle, path: String) -> BoxFuture<Result<(), AppError>>;
    fn draft_candidate(
        &self,
        app: AppHandle,
        request: DraftVoiceCandidateRequest,
    ) -> BoxFuture<Result<serde_json::Value, AppError>>;
    fn get_candidate(
        &self,
        app: AppHandle,
        candidate_id: String,
    ) -> BoxFuture<Result<VoiceCandidate, AppError>>;
    fn list_candidates(&self, app: AppHandle) -> BoxFuture<Result<Vec<VoiceCandidate>, AppError>>;
    fn get_active_candidate_run(
        &self,
        app: AppHandle,
    ) -> BoxFuture<Result<Option<serde_json::Value>, AppError>>;
    fn mark_candidate_auditioned(
        &self,
        app: AppHandle,
        candidate_id: String,
    ) -> BoxFuture<Result<VoiceCandidate, AppError>>;
    fn discard_candidate(
        &self,
        app: AppHandle,
        candidate_id: String,
    ) -> BoxFuture<Result<(), AppError>>;
    fn create_profile_from_candidate(
        &self,
        app: AppHandle,
        request: CreateCandidateVoiceRequest,
    ) -> BoxFuture<Result<VoiceLibraryRevision, AppError>>;
    fn list_profiles(
        &self,
        app: AppHandle,
    ) -> BoxFuture<Result<Vec<VoiceProfileHistory>, AppError>>;
    fn rename_profile(
        &self,
        app: AppHandle,
        request: RenameVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>>;
    fn revise_profile(
        &self,
        app: AppHandle,
        request: ReviseVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>>;
    fn archive_profile(
        &self,
        app: AppHandle,
        request: ArchiveVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>>;
    fn unarchive_profile(
        &self,
        app: AppHandle,
        request: UnarchiveVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>>;
    fn delete_profile(
        &self,
        app: AppHandle,
        request: DeleteVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>>;
    fn prepare_reference(
        &self,
        app: AppHandle,
        request: PrepareVoiceReferenceRequest,
    ) -> BoxFuture<Result<PreparedVoiceReference, AppError>>;
    fn authorize_reference_source(
        &self,
        app: AppHandle,
        source_path: String,
    ) -> BoxFuture<Result<String, AppError>>;
    fn authorize_speech_output_asset(
        &self,
        app: AppHandle,
        project_id: String,
        revision_id: String,
    ) -> BoxFuture<Result<(PathBuf, String), AppError>>;
}

pub(crate) struct VoicesHostHook(pub Arc<dyn VoicesHost>);

pub(super) fn get(app: &AppHandle) -> Result<Arc<dyn VoicesHost>, AppError> {
    app.try_state::<VoicesHostHook>()
        .map(|hook| Arc::clone(&hook.0))
        .ok_or_else(|| AppError::internal("Voices backend host is not installed"))
}
