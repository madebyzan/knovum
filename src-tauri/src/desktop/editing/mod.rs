#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(target_os = "macos"))]
mod unsupported;

#[cfg(target_os = "macos")]
use macos as os;
#[cfg(not(target_os = "macos"))]
use unsupported as os;

use tauri::{AppHandle, Runtime, Webview};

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
pub(crate) async fn execute_editing_action<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    command: EditingCommand,
) -> Result<bool, AppError> {
    os::execute_editing_action(app, webview, command).await
}
