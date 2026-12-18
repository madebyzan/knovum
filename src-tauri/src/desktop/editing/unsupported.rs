use tauri::{AppHandle, Runtime};

use super::EditingCommand;
use crate::foundation::app_error::{AppError, AppErrorCode};

pub(super) async fn execute_editing_command<R: Runtime>(
    _app: AppHandle<R>,
    _command: EditingCommand,
) -> Result<bool, AppError> {
    Err(AppError::new(
        AppErrorCode::OperationFailed,
        "Application-menu text editing is unavailable on this platform",
    ))
}
