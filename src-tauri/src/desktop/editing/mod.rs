#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(target_os = "macos"))]
mod unsupported;

#[cfg(target_os = "macos")]
use macos as os;
#[cfg(not(target_os = "macos"))]
use unsupported as os;

use tauri::{AppHandle, Runtime};

use crate::foundation::app_error::AppError;

/// The editing actions AppKit can perform on the focused text control through the responder chain.
#[derive(Clone, Copy, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "kebab-case")]
pub(crate) enum EditingCommand {
    Undo,
    Redo,
    Cut,
    Copy,
    Paste,
    SelectAll,
}

#[tauri::command]
pub(crate) async fn execute_editing_command<R: Runtime>(
    app: AppHandle<R>,
    command: EditingCommand,
) -> Result<bool, AppError> {
    os::execute_editing_command(app, command).await
}
