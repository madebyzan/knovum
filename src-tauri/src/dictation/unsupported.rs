use tauri::{plugin::TauriPlugin, Wry};

use crate::foundation::app_error::{AppError, AppResult};

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("dictation")
        .invoke_handler(tauri::generate_handler![
            get_state,
            cancel_session,
            dismiss_transcription,
            copy_transcription
        ])
        .build()
}

#[tauri::command]
fn get_state() -> AppResult<()> {
    Err(unsupported())
}

#[tauri::command]
fn cancel_session() -> AppResult<()> {
    Err(unsupported())
}

#[tauri::command]
fn dismiss_transcription() -> AppResult<()> {
    Err(unsupported())
}

#[tauri::command]
fn copy_transcription() -> AppResult<()> {
    Err(unsupported())
}

fn unsupported() -> AppError {
    AppError::new(
        crate::foundation::app_error::AppErrorCode::UnsupportedDevice,
        "Desktop dictation is available on Apple Silicon macOS and x64 Windows",
    )
}
