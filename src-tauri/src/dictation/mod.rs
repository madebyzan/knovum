pub(crate) mod contracts;
#[cfg(knovum_supported_desktop)]
pub(crate) struct WindowFocusHook<R: tauri::Runtime>(
    pub(crate) fn(&tauri::AppHandle<R>) -> Result<(), String>,
);
#[cfg(knovum_supported_desktop)]
pub(crate) type InboxCaptureFuture =
    std::pin::Pin<Box<dyn std::future::Future<Output = Result<String, String>> + Send>>;
#[cfg(knovum_supported_desktop)]
pub(crate) struct InboxCaptureHook<R: tauri::Runtime>(
    pub(crate) fn(tauri::AppHandle<R>, contracts::InboxCapturePayload) -> InboxCaptureFuture,
);
#[cfg(not(knovum_supported_desktop))]
pub(crate) mod unsupported;

#[cfg(knovum_supported_desktop)]
mod actor;
#[cfg(knovum_supported_desktop)]
mod completion;
#[cfg(knovum_supported_desktop)]
mod engine;
#[cfg(knovum_supported_desktop)]
mod insertion;
#[cfg(knovum_supported_desktop)]
mod lifecycle;
#[cfg(knovum_supported_desktop)]
mod progress;
#[cfg(knovum_supported_desktop)]
mod recorder;
#[cfg(knovum_supported_desktop)]
mod session;
#[cfg(knovum_supported_desktop)]
mod transcription;

#[cfg(knovum_supported_desktop)]
mod runtime {
    use std::sync::Arc;

    use tauri::{plugin::TauriPlugin, AppHandle, Manager, State, Wry};

    use super::{
        contracts::{DictationDeliveryMode, DictationSnapshot},
        engine::DictationEngine,
        insertion,
        session::DictationAction,
    };
    use crate::foundation::app_error::{AppError, AppResult};

    pub(crate) fn dispatch_shortcut(
        app: &AppHandle<Wry>,
        mode: DictationDeliveryMode,
        pressed: bool,
    ) {
        let action = if pressed {
            DictationAction::Press(mode)
        } else {
            DictationAction::Release
        };
        if let Some(engine) = app.try_state::<Arc<DictationEngine>>() {
            engine.dispatch(action);
        }
    }

    pub(crate) fn plugin() -> TauriPlugin<Wry> {
        tauri::plugin::Builder::new("dictation")
            .setup(|app, _api| {
                app.manage(Arc::new(DictationEngine::start(app.clone())));
                Ok(())
            })
            .on_event(|app, event| {
                if matches!(event, tauri::RunEvent::Exit) {
                    if let Some(engine) = app.try_state::<Arc<DictationEngine>>() {
                        engine.dispatch(DictationAction::Shutdown);
                    }
                }
            })
            .invoke_handler(tauri::generate_handler![
                get_state,
                cancel_session,
                dismiss_transcription,
                copy_transcription
            ])
            .build()
    }

    #[tauri::command]
    fn get_state(engine: State<'_, Arc<DictationEngine>>) -> AppResult<DictationSnapshot> {
        engine.snapshot().map_err(AppError::from)
    }

    #[tauri::command]
    fn cancel_session(engine: State<'_, Arc<DictationEngine>>) {
        engine.dispatch(DictationAction::Cancel);
    }

    #[tauri::command]
    fn dismiss_transcription(engine: State<'_, Arc<DictationEngine>>) {
        engine.dispatch(DictationAction::Dismiss);
    }

    #[tauri::command]
    async fn copy_transcription(engine: State<'_, Arc<DictationEngine>>) -> AppResult<()> {
        let text = engine
            .snapshot()
            .map_err(AppError::from)?
            .text
            .ok_or_else(|| AppError::invalid("No dictation result is available"))?;
        crate::foundation::blocking::run(move || insertion::copy_text(text))
            .await
            .map_err(AppError::from)
    }
}

#[cfg(knovum_supported_desktop)]
pub(crate) use runtime::{dispatch_shortcut, plugin};
