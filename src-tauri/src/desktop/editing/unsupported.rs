use tauri::{AppHandle, Runtime, Webview};

use super::EditingCommand;
use crate::foundation::app_error::{AppError, AppErrorCode};

pub(super) async fn execute_editing_action<R: Runtime>(
    _app: AppHandle<R>,
    _webview: Webview<R>,
    _command: EditingCommand,
) -> Result<bool, AppError> {
    Err(AppError::new(
        AppErrorCode::OperationFailed,
        "Application-menu text editing is unavailable on this platform",
    ))
}
