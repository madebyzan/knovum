use std::sync::{Arc, RwLock};

use tauri::{AppHandle, Manager, Runtime};
use tokio::sync::mpsc::UnboundedSender;
use tokio_util::sync::CancellationToken;

use super::{
    completion, insertion,
    recorder::Recorder,
    session::{ActiveSession, DictationAction},
    transcription,
};
use crate::dictation::contracts::{
    DictationDeliveryMode, DictationFailure, DictationPhase, DictationSnapshot, RecordedAudio,
};

pub(super) fn cleanup_cache<R: Runtime>(app: &AppHandle<R>) {
    let Ok(directory) = app.path().app_cache_dir() else {
        return;
    };
    if let Err(error) = std::fs::remove_dir_all(directory.join("dictation")) {
        if error.kind() != std::io::ErrorKind::NotFound {
            log::warn!("failed to clean stale dictation audio: {error}");
        }
    }
}

pub(super) fn start<R: Runtime>(
    app: &AppHandle<R>,
    sender: &UnboundedSender<DictationAction>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    active: &mut ActiveSession,
    mode: DictationDeliveryMode,
) {
    if !matches!(active, ActiveSession::Idle) {
        return;
    }
    let id = uuid::Uuid::new_v4().to_string();
    let capture = (|| {
        let model = knovum_local_resources::model_selection::transcription(
            &crate::foundation::tauri_paths::TauriSettingsStore::settings(app),
        )
        .map_err(|error| DictationFailure::classified("local_resource_unavailable", error))?;
        let target = match mode {
            DictationDeliveryMode::InsertAtCursor => {
                Some(insertion::capture_target().map_err(|error| {
                    DictationFailure::classified("dictation_target_unavailable", error)
                })?)
            }
            DictationDeliveryMode::CaptureToInbox => insertion::capture_target().ok(),
        };
        let directory = app
            .path()
            .app_cache_dir()
            .map_err(|error| {
                DictationFailure::classified("dictation_audio_cache_failed", error.to_string())
            })?
            .join("dictation");
        std::fs::create_dir_all(&directory).map_err(|error| {
            DictationFailure::classified("dictation_audio_cache_failed", error.to_string())
        })?;
        let wav = directory.join(format!("{id}.wav"));
        let failure_tx = sender.clone();
        let failure_session = id.clone();
        let recorder = Box::new(Recorder::start(Arc::new(move |failure| {
            let _ = failure_tx.send(DictationAction::DeviceFailed {
                session_id: failure_session.clone(),
                failure,
            });
        }))?);
        Ok::<_, DictationFailure>((target, wav, recorder, model))
    })();
    match capture {
        Ok((target, wav, recorder, model)) => {
            let target_name = target.as_ref().map(|value| value.display_name().to_owned());
            let started_at_ms = epoch_millis();
            *active = ActiveSession::Recording {
                id: id.clone(),
                mode,
                target,
                started_at_ms,
                recorder,
                wav,
                model,
            };
            completion::publish(
                app,
                snapshot,
                DictationSnapshot {
                    phase: DictationPhase::Recording,
                    delivery_mode: mode,
                    session_id: Some(id),
                    started_at: Some(started_at_ms),
                    target_application_name: target_name,
                    ..DictationSnapshot::default()
                },
            );
        }
        Err(error) => completion::fail(app, snapshot, Some(id), error),
    }
}

pub(super) async fn stop<R: Runtime>(
    app: &AppHandle<R>,
    sender: &UnboundedSender<DictationAction>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    active: &mut ActiveSession,
) {
    let session = std::mem::replace(active, ActiveSession::Idle);
    let ActiveSession::Recording {
        id,
        mode,
        target,
        started_at_ms,
        recorder,
        wav,
        model,
    } = session
    else {
        *active = session;
        return;
    };
    let output = wav.clone();
    let recording = match crate::foundation::blocking::run(move || recorder.finish(&output)).await {
        Ok(value) => value,
        Err(error) => {
            let _ = tokio::fs::remove_file(&wav).await;
            completion::fail(app, snapshot, Some(id), error);
            return;
        }
    };
    let cancellation = CancellationToken::new();
    *active = ActiveSession::Transcribing {
        id: id.clone(),
        cancellation: cancellation.clone(),
    };
    let target_name = target.as_ref().map(|value| value.display_name().to_owned());
    completion::publish(
        app,
        snapshot,
        DictationSnapshot {
            phase: DictationPhase::PreparingResources,
            delivery_mode: mode,
            session_id: Some(id.clone()),
            target_application_name: target_name,
            ..DictationSnapshot::default()
        },
    );
    spawn_transcription(
        app.clone(),
        sender.clone(),
        TranscriptionJob {
            session_id: id,
            mode,
            target,
            captured_at_ms: started_at_ms,
            wav,
            recording,
            model,
            cancellation,
        },
    );
}

struct TranscriptionJob {
    session_id: String,
    mode: DictationDeliveryMode,
    target: Option<insertion::InsertionTarget>,
    captured_at_ms: u64,
    wav: std::path::PathBuf,
    recording: RecordedAudio,
    model: knovum_local_resources::model_catalog::LocalModelId,
    cancellation: CancellationToken,
}

fn spawn_transcription<R: Runtime>(
    app: AppHandle<R>,
    sender: UnboundedSender<DictationAction>,
    job: TranscriptionJob,
) {
    tauri::async_runtime::spawn(async move {
        let TranscriptionJob {
            session_id,
            mode,
            target,
            captured_at_ms,
            wav,
            recording,
            model,
            cancellation,
        } = job;
        let capture = transcription::transcribe(
            &app,
            &session_id,
            wav.clone(),
            recording,
            model,
            &cancellation,
            &mut |progress| {
                let _ = sender.send(DictationAction::PreparationProgress {
                    session_id: session_id.clone(),
                    progress,
                });
            },
        )
        .await;
        if let Err(error) = tokio::fs::remove_file(&wav).await {
            if error.kind() != std::io::ErrorKind::NotFound {
                log::warn!("failed to remove temporary dictation audio: {error}");
            }
        }
        let _ = sender.send(DictationAction::Finished {
            session_id,
            mode,
            target,
            captured_at_ms,
            transcription: capture,
        });
    });
}

pub(super) fn cancel<R: Runtime>(
    app: &AppHandle<R>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    active: &mut ActiveSession,
) {
    match std::mem::replace(active, ActiveSession::Idle) {
        ActiveSession::Recording { wav, .. } => {
            let _ = std::fs::remove_file(wav);
        }
        ActiveSession::Transcribing { cancellation, .. } => cancellation.cancel(),
        ActiveSession::Idle => {}
    }
    completion::publish(app, snapshot, DictationSnapshot::default());
}

pub(super) fn device_failed<R: Runtime>(
    app: &AppHandle<R>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    active: &mut ActiveSession,
    session_id: String,
    failure: DictationFailure,
) {
    if matches!(active, ActiveSession::Recording { id, .. } if id == &session_id) {
        *active = ActiveSession::Idle;
        let (code, message) = failure.into_parts();
        completion::publish(
            app,
            snapshot,
            DictationSnapshot::failed(Some(session_id), code, message),
        );
        completion::reveal(app);
    }
}

fn epoch_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |duration| duration.as_millis() as u64)
}
