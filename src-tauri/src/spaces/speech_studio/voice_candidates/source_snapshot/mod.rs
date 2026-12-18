mod io;

use crate::spaces::speech_studio::asset_publication::PublicationOwnerKind;

use super::{
    DraftVoiceCandidateRequest, ReferenceSourceSnapshot, VoiceCandidateSource,
    VoiceCandidateStepConfiguration,
};

pub(super) use io::{copy, remove_managed_snapshot, validate_source_metadata};

pub(super) struct FrozenConfiguration {
    pub configuration: VoiceCandidateStepConfiguration,
    pub request_digest: String,
    pub publication_id: Option<String>,
}

pub(super) async fn freeze(
    app: &tauri::AppHandle,
    pool: &sqlx::SqlitePool,
    request: DraftVoiceCandidateRequest,
    digest: String,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<FrozenConfiguration, String> {
    if cancellation.is_cancelled() {
        return Err("cancelled".into());
    }
    let frozen = match &request.source {
        VoiceCandidateSource::Designed { .. } => None,
        VoiceCandidateSource::Reference { source_path, .. } => Some(
            freeze_reference(
                app,
                pool,
                &request,
                std::path::PathBuf::from(source_path),
                cancellation,
            )
            .await?,
        ),
    };
    let (reference_source, publication_id) = match frozen {
        Some((snapshot, publication_id)) => (Some(snapshot), Some(publication_id)),
        None => (None, None),
    };
    Ok(FrozenConfiguration {
        configuration: VoiceCandidateStepConfiguration {
            request,
            reference_source,
        },
        request_digest: digest,
        publication_id,
    })
}

async fn freeze_reference(
    app: &tauri::AppHandle,
    pool: &sqlx::SqlitePool,
    request: &DraftVoiceCandidateRequest,
    path: std::path::PathBuf,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<(ReferenceSourceSnapshot, String), String> {
    let path = crate::spaces::assets::authorize_media_source(app, &path)?;
    let metadata = std::fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
    validate_source_metadata(&metadata)?;
    publish_snapshot(app, pool, request, &path, metadata.len(), cancellation).await
}

async fn publish_snapshot(
    app: &tauri::AppHandle,
    pool: &sqlx::SqlitePool,
    request: &DraftVoiceCandidateRequest,
    source: &std::path::Path,
    byte_length: u64,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<(ReferenceSourceSnapshot, String), String> {
    let VoiceCandidateSource::Reference {
        start_ms,
        end_ms,
        source_revision,
        isolate_voice,
        ..
    } = &request.source
    else {
        return Err("Voice candidate has no reference selection".into());
    };
    let interval = (*start_ms, *end_ms);
    let directory = crate::spaces::assets::asset_directory(app)?
        .join("speech")
        .join("voice-candidate-inputs");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let target = directory.join(format!("{}.input", request.request_id));
    let part = directory.join(format!(".{}.input.part", request.request_id));
    if target.exists() || part.exists() {
        return Err("Voice candidate source snapshot path is already occupied".into());
    }
    let publication_id = super::super::asset_publication::stage_unowned(
        pool,
        &crate::spaces::authorization::RunScope::Application,
        super::super::asset_publication::PendingAsset {
            owner_kind: PublicationOwnerKind::VoiceCandidateInput,
            owner_id: &request.request_id,
            asset_path: &target,
            part_path: Some(&part),
            sha256: &"0".repeat(64),
        },
    )
    .await?;
    let original = source.to_owned();
    let prepared = part.clone();
    let reviewed_revision = source_revision.clone();
    let duration_bounds = request.model.reference_duration();
    let handle = app.clone();
    let cancel = cancellation.clone();
    let isolation = directory.join(format!(".{}.isolation", request.request_id));
    let preparation: Result<ReferenceSourceSnapshot, String> = async {
        let clip = crate::foundation::blocking::run(move || -> Result<_, String> {
            let (revision, audio) = super::super::voice_assets::prepare_reference_clip_with_bounds(
                &handle,
                &original,
                &prepared,
                byte_length,
                &cancel,
                interval,
                (duration_bounds.min_ms, duration_bounds.max_ms),
            )?;
            if revision != reviewed_revision {
                return Err(
                    "stale_revision: Reference changed after preparation and transcript review"
                        .into(),
                );
            }
            Ok(audio)
        })
        .await?;
        let audio = if *isolate_voice {
            isolate(
                app,
                request,
                &part,
                &clip,
                &isolation,
                interval.1 - interval.0,
                cancellation,
            )
            .await?
        } else {
            clip
        };
        std::fs::rename(&part, &target).map_err(|error| error.to_string())?;
        super::super::asset_publication::seal_unowned(pool, &publication_id, &audio.sha256).await?;
        Ok(ReferenceSourceSnapshot {
            asset_path: target.to_string_lossy().into_owned(),
            byte_length: audio.byte_length,
            source_revision: format!("sha256:{}", audio.sha256),
            duration_ms: interval.1 - interval.0,
        })
    }
    .await;
    match preparation {
        Ok(snapshot) => Ok((snapshot, publication_id)),
        Err(error) => {
            if isolation.exists() {
                std::fs::remove_dir_all(&isolation).map_err(|cleanup| {
                    format!("{error}; voice isolation cleanup failed: {cleanup}")
                })?;
            }
            super::super::asset_publication::abandon(app, pool, &publication_id)
                .await
                .map_err(|cleanup| format!("{error}; voice source cleanup failed: {cleanup}"))?;
            Err(error)
        }
    }
}

/// Replaces the clip at `part` with the voice alone: the clip is separated by the chosen
/// separation model and its vocals are brought back to the reference format in its place.
async fn isolate(
    app: &tauri::AppHandle,
    request: &DraftVoiceCandidateRequest,
    part: &std::path::Path,
    clip: &knovum_inference_contracts::speech_wire::AudioFileReference,
    workspace: &std::path::Path,
    duration_ms: u64,
    cancellation: &tokio_util::sync::CancellationToken,
) -> Result<knovum_inference_contracts::speech_wire::AudioFileReference, String> {
    use crate::spaces::speech_studio::source_separation::separate::{self, Requester, Separation};
    let request_id = request.request_id.as_str();
    let bounds = request.model.reference_duration();
    let VoiceCandidateSource::Reference {
        isolation_model, ..
    } = &request.source
    else {
        return Err("Voice candidate has no reference selection".into());
    };
    std::fs::create_dir(workspace).map_err(|error| error.to_string())?;
    let vocals = workspace.join("vocals.wav");
    let background = workspace.join("background.wav");
    separate::separate(Separation {
        app,
        model: *isolation_model,
        path: part,
        source: &crate::spaces::speech_studio::video_config::SpeechMediaSource {
            asset_path: part.to_string_lossy().into_owned(),
            source_revision: format!("sha256:{}", clip.sha256),
            duration_ms,
        },
        requester: Requester {
            request_id,
            owner_kind: "voice_candidate_isolation",
            owner_id: request_id,
            attempt_id: request_id,
            attempt_epoch: 0,
        },
        workspace,
        targets: crate::ai::local_runtime::separation::SeparationTargets {
            vocals: &vocals,
            background: &background,
        },
        cancellation,
    })
    .await?;
    let (app, part, workspace) = (app.clone(), part.to_owned(), workspace.to_owned());
    let cancellation = cancellation.clone();
    crate::foundation::blocking::run(move || {
        std::fs::remove_file(&part).map_err(|error| error.to_string())?;
        let audio = super::super::voice_assets::conform_reference(
            &app,
            &vocals,
            &part,
            &cancellation,
            (bounds.min_ms, bounds.max_ms),
        )?;
        std::fs::remove_dir_all(&workspace).map_err(|error| error.to_string())?;
        Ok(audio)
    })
    .await
}
