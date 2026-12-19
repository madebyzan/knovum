use std::path::PathBuf;

use tauri::{ipc::Channel, AppHandle};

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
    spaces::{speech_studio::voice_candidates::commands as candidate_commands, voice_library},
    voices::host::{BoxFuture, VoicesHost},
};

pub(super) struct AppVoicesHost;

impl VoicesHost for AppVoicesHost {
    fn list_revisions(
        &self,
        app: AppHandle,
    ) -> BoxFuture<Result<Vec<VoiceLibraryRevision>, AppError>> {
        Box::pin(voice_library::commands::list_revisions(app))
    }

    fn create_preset(
        &self,
        app: AppHandle,
        request: CreatePresetVoiceRequest,
    ) -> BoxFuture<Result<VoiceLibraryRevision, AppError>> {
        Box::pin(voice_library::commands::create_preset(app, request))
    }

    fn preview(
        &self,
        app: AppHandle,
        request: PreviewVoiceRequest,
        on_progress: Channel<SpeechGenerationProgress>,
        on_audio_chunk: Channel<SpeechPreviewAudioChunk>,
    ) -> BoxFuture<Result<SpeechAudioOutput, AppError>> {
        Box::pin(voice_library::preview::preview(
            app,
            request,
            on_progress,
            on_audio_chunk,
        ))
    }

    fn discard_preview(&self, app: AppHandle, path: String) -> BoxFuture<Result<(), AppError>> {
        Box::pin(voice_library::preview::discard_preview(app, path))
    }

    fn draft_candidate(
        &self,
        app: AppHandle,
        request: DraftVoiceCandidateRequest,
    ) -> BoxFuture<Result<serde_json::Value, AppError>> {
        Box::pin(async move {
            let run = candidate_commands::draft_candidate(app, request).await?;
            serde_json::to_value(run).map_err(|error| AppError::internal(error.to_string()))
        })
    }

    fn get_candidate(
        &self,
        app: AppHandle,
        candidate_id: String,
    ) -> BoxFuture<Result<VoiceCandidate, AppError>> {
        Box::pin(candidate_commands::get_candidate(app, candidate_id))
    }

    fn list_candidates(&self, app: AppHandle) -> BoxFuture<Result<Vec<VoiceCandidate>, AppError>> {
        Box::pin(candidate_commands::list_candidates(app))
    }

    fn get_active_candidate_run(
        &self,
        app: AppHandle,
    ) -> BoxFuture<Result<Option<serde_json::Value>, AppError>> {
        Box::pin(async move {
            let run = candidate_commands::get_active_candidate_run(app).await?;
            run.map(serde_json::to_value)
                .transpose()
                .map_err(|error| AppError::internal(error.to_string()))
        })
    }

    fn mark_candidate_auditioned(
        &self,
        app: AppHandle,
        candidate_id: String,
    ) -> BoxFuture<Result<VoiceCandidate, AppError>> {
        Box::pin(candidate_commands::mark_candidate_auditioned(
            app,
            candidate_id,
        ))
    }

    fn discard_candidate(
        &self,
        app: AppHandle,
        candidate_id: String,
    ) -> BoxFuture<Result<(), AppError>> {
        Box::pin(candidate_commands::discard_candidate(app, candidate_id))
    }

    fn create_profile_from_candidate(
        &self,
        app: AppHandle,
        request: CreateCandidateVoiceRequest,
    ) -> BoxFuture<Result<VoiceLibraryRevision, AppError>> {
        Box::pin(voice_library::creation::create_profile_from_candidate(
            app, request,
        ))
    }

    fn list_profiles(
        &self,
        app: AppHandle,
    ) -> BoxFuture<Result<Vec<VoiceProfileHistory>, AppError>> {
        Box::pin(voice_library::profiles::list_profiles(app))
    }

    fn rename_profile(
        &self,
        app: AppHandle,
        request: RenameVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>> {
        Box::pin(voice_library::profiles::rename_profile(app, request))
    }

    fn revise_profile(
        &self,
        app: AppHandle,
        request: ReviseVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>> {
        Box::pin(voice_library::profiles::revise_profile(app, request))
    }

    fn archive_profile(
        &self,
        app: AppHandle,
        request: ArchiveVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>> {
        Box::pin(voice_library::profiles::archive_profile(app, request))
    }

    fn unarchive_profile(
        &self,
        app: AppHandle,
        request: UnarchiveVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>> {
        Box::pin(voice_library::profiles::unarchive_profile(app, request))
    }

    fn delete_profile(
        &self,
        app: AppHandle,
        request: DeleteVoiceProfileRequest,
    ) -> BoxFuture<Result<(), AppError>> {
        Box::pin(voice_library::profiles::delete_profile(app, request))
    }

    fn prepare_reference(
        &self,
        app: AppHandle,
        request: PrepareVoiceReferenceRequest,
    ) -> BoxFuture<Result<PreparedVoiceReference, AppError>> {
        Box::pin(voice_library::reference_preparation::prepare_reference(
            app, request,
        ))
    }

    fn authorize_reference_source(
        &self,
        app: AppHandle,
        source_path: String,
    ) -> BoxFuture<Result<String, AppError>> {
        Box::pin(voice_library::reference_preparation::authorize_reference_source(app, source_path))
    }

    fn authorize_speech_output_asset(
        &self,
        app: AppHandle,
        project_id: String,
        revision_id: String,
    ) -> BoxFuture<Result<(PathBuf, String), AppError>> {
        Box::pin(async move {
            voice_library::authorize_speech_output_asset(&app, &project_id, &revision_id)
                .await
                .map_err(Into::into)
        })
    }
}
