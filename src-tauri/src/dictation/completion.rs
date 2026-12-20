use std::sync::{Arc, RwLock};

use tauri::{AppHandle, Emitter, Manager, Runtime};

use super::{
    insertion::{self, InsertionTarget},
    session::ActiveSession,
};
use crate::dictation::contracts::{
    DictationDeliveryMode, DictationFailure, DictationPhase, DictationSnapshot,
    InboxCapturePayload, InsertionOutcome, TranscriptionOutcome,
};

const STATE_EVENT: &str = crate::foundation::tauri_events::DICTATION_STATE;

pub(super) struct FinishInput {
    pub(super) session_id: String,
    pub(super) mode: DictationDeliveryMode,
    pub(super) target: Option<InsertionTarget>,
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
        Ok(transcription) => match input.mode {
            DictationDeliveryMode::InsertAtCursor => {
                publish_cursor_insertion(
                    app,
                    snapshot,
                    input.session_id,
                    input.target,
                    transcription,
                )
                .await
            }
            DictationDeliveryMode::CaptureToInbox => {
                publish_inbox_capture(
                    app,
                    snapshot,
                    input.session_id,
                    input.target,
                    input.captured_at_ms,
                    transcription,
                )
                .await
            }
        },
        Err(DictationFailure::Cancelled) => publish(app, snapshot, DictationSnapshot::default()),
        Err(failure) => fail(app, snapshot, Some(input.session_id), failure),
    }
}

async fn publish_inbox_capture<R: Runtime>(
    app: &AppHandle<R>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    session_id: String,
    target: Option<InsertionTarget>,
    captured_at_ms: u64,
    transcription: TranscriptionOutcome,
) {
    let source_application_name = target.as_ref().map(|value| value.display_name().to_owned());
    if transcription.text.trim().is_empty() {
        publish(
            app,
            snapshot,
            DictationSnapshot {
                phase: DictationPhase::Result,
                delivery_mode: DictationDeliveryMode::CaptureToInbox,
                session_id: Some(session_id),
                target_application_name: source_application_name,
                text: Some(transcription.text),
                language: Some(transcription.language),
                insertion: Some(InsertionOutcome::NotAttempted),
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
                delivery_mode: DictationDeliveryMode::CaptureToInbox,
                session_id: Some(session_id),
                target_application_name: source_application_name,
                text: Some(transcription.text),
                language: Some(transcription.language),
                insertion: Some(InsertionOutcome::SavedToInbox),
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
                    delivery_mode: DictationDeliveryMode::CaptureToInbox,
                    session_id: Some(session_id),
                    target_application_name: source_application_name,
                    text: Some(transcription.text),
                    language: Some(transcription.language),
                    insertion: Some(InsertionOutcome::Failed),
                    error_code: Some("dictation_inbox_capture_failed".into()),
                    error_message: Some(error),
                    ..DictationSnapshot::default()
                },
            );
            reveal(app);
        }
    }
}

async fn publish_cursor_insertion<R: Runtime>(
    app: &AppHandle<R>,
    snapshot: &Arc<RwLock<DictationSnapshot>>,
    session_id: String,
    target: Option<InsertionTarget>,
    transcription: TranscriptionOutcome,
) {
    let text = transcription.text.clone();
    let insertion = match target {
        Some(target) => crate::foundation::blocking::run(move || {
            Ok::<_, String>(insertion::insert(&target, &text))
        })
        .await
        .unwrap_or_else(|error| insertion::InsertionDecision {
            outcome: InsertionOutcome::Failed,
            message: Some(error),
        }),
        None => insertion::InsertionDecision {
            outcome: InsertionOutcome::Failed,
            message: Some("Target application is unavailable".into()),
        },
    };
    let needs_attention = !matches!(insertion.outcome, InsertionOutcome::Inserted);
    let error_code = match insertion.outcome {
        InsertionOutcome::Inserted | InsertionOutcome::SavedToInbox => None,
        InsertionOutcome::NotAttempted => Some("dictation_empty_result"),
        InsertionOutcome::FocusChanged => Some("dictation_focus_changed"),
        InsertionOutcome::PermissionDenied => Some("dictation_permission_denied"),
        InsertionOutcome::Failed => Some("dictation_insertion_failed"),
    };
    publish(
        app,
        snapshot,
        DictationSnapshot {
            phase: DictationPhase::Result,
            delivery_mode: DictationDeliveryMode::InsertAtCursor,
            session_id: Some(session_id),
            text: Some(transcription.text),
            language: Some(transcription.language),
            insertion: Some(insertion.outcome),
            error_code: error_code.map(str::to_owned),
            error_message: insertion.message,
            ..DictationSnapshot::default()
        },
    );
    if needs_attention {
        reveal(app);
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
