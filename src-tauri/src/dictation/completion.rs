use std::sync::{Arc, RwLock};

use tauri::{AppHandle, Emitter, Manager, Runtime};

use super::session::ActiveSession;
use crate::dictation::contracts::{
    DictationCaptureOutcome, DictationFailure, DictationPhase, DictationSnapshot,
    InboxCapturePayload, TranscriptionOutcome,
};

const STATE_EVENT: &str = crate::foundation::tauri_events::DICTATION_STATE;

pub(super) struct FinishInput {
    pub(super) session_id: String,
    pub(super) source_application_name: Option<String>,
    pub(super) captured_at_ms: u64,
    pub(super) transcription: Result<TranscriptionOutcome, DictationFailure>,
}

pub(super) async fn finish<R: Runtime>(
    app: &AppHandle<R>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    active: &mut ActiveSession,
    input: FinishInput,
) {
    if !matches!(active, ActiveSession::Transcribing { id, .. } if id == &input.session_id) {
        return;
    }
    *active = ActiveSession::Idle;
    match input.transcription {
        Ok(transcription) => {
            publish_inbox_capture(
                app,
                snapshot,
                input.session_id,
                input.source_application_name,
                input.captured_at_ms,
                transcription,
            )
            .await;
        }
        Err(DictationFailure::Cancelled) => publish(app, snapshot, DictationSnapshot::default()),
        Err(failure) => fail(app, snapshot, Some(input.session_id), failure),
    }
}

async fn publish_inbox_capture<R: Runtime>(
    app: &AppHandle<R>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    session_id: String,
    source_application_name: Option<String>,
    captured_at_ms: u64,
    transcription: TranscriptionOutcome,
) {
    if transcription.text.trim().is_empty() {
        publish(
            app,
            snapshot,
            DictationSnapshot {
                phase: DictationPhase::Result,
                session_id: Some(session_id),
                source_application_name,
                text: Some(transcription.text),
                language: Some(transcription.language),
                outcome: Some(DictationCaptureOutcome::Empty),
                error_code: Some("dictation_empty_result".into()),
                ..DictationSnapshot::default()
            },
        );
        return;
    }
    let outcome = match app.try_state::<super::InboxCaptureHook<R>>() {
        Some(hook) => {
            (hook.0)(
                app.clone(),
                InboxCapturePayload {
                    text: transcription.text.clone(),
                    source_application_name: source_application_name.clone(),
                    captured_at_ms,
                },
            )
            .await
        }
        None => Err("Voice-to-Inbox capture hook is unavailable".into()),
    };
    match outcome {
        Ok(node_id) => publish(
            app,
            snapshot,
            DictationSnapshot {
                phase: DictationPhase::Result,
                session_id: Some(session_id),
                source_application_name,
                text: Some(transcription.text),
                language: Some(transcription.language),
                outcome: Some(DictationCaptureOutcome::SavedToInbox),
                captured_node_id: Some(node_id),
                ..DictationSnapshot::default()
            },
        ),
        Err(error) => {
            publish(
                app,
                snapshot,
                DictationSnapshot {
                    phase: DictationPhase::Result,
                    session_id: Some(session_id),
                    source_application_name,
                    text: Some(transcription.text),
                    language: Some(transcription.language),
                    outcome: Some(DictationCaptureOutcome::Failed),
                    error_code: Some("dictation_inbox_capture_failed".into()),
                    error_message: Some(error),
                    ..DictationSnapshot::default()
                },
            );
            reveal(app);
        }
    }
}

pub(super) fn fail<R: Runtime>(
    app: &AppHandle<R>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    session_id: Option<String>,
    failure: DictationFailure,
) {
    let (code, message) = failure.into_parts();
    publish(
        app,
        snapshot,
        DictationSnapshot::failed(session_id, code, message),
    );
    reveal(app);
}

pub(super) fn publish<R: Runtime>(
    app: &AppHandle<R>,
    shared: &Arc<RwLock<DictationSnapshot>>,
    value: DictationSnapshot,
) {
    if let Ok(mut snapshot) = shared.write() {
        *snapshot = value.clone();
    }
    if let Err(error) = app.emit(STATE_EVENT, value) {
        log::warn!("failed to emit dictation state: {error}");
    }
}

pub(super) fn reveal<R: Runtime>(app: &AppHandle<R>) {
    if let Some(hook) = app.try_state::<super::WindowFocusHook<R>>() {
        if let Err(error) = (hook.0)(app) {
            log::warn!("failed to reveal dictation result: {error}");
        }
    }
}
