use objc2::{sel, MainThreadMarker};
use objc2_app_kit::NSApplication;
use tauri::{AppHandle, Runtime};

use super::EditingCommand;
use crate::foundation::app_error::{AppError, AppErrorCode};

pub(super) async fn execute_editing_command<R: Runtime>(
    app: AppHandle<R>,
    command: EditingCommand,
) -> Result<bool, AppError> {
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = sender.send(perform(command));
    })
    .map_err(|error| {
        AppError::new(
            AppErrorCode::OperationFailed,
            format!("Editing command could not reach the main thread: {error}"),
        )
    })?;
    receiver.await.map_err(|_| {
        AppError::new(
            AppErrorCode::Cancelled,
            "Editing command did not finish on the main thread",
        )
    })?
}

fn perform(command: EditingCommand) -> Result<bool, AppError> {
    let marker = MainThreadMarker::new().ok_or_else(|| {
        AppError::new(
            AppErrorCode::Internal,
            "Editing command is not running on the AppKit main thread",
        )
    })?;
    let selector = match command {
        EditingCommand::Undo => sel!(undo:),
        EditingCommand::Redo => sel!(redo:),
        EditingCommand::Cut => sel!(cut:),
        EditingCommand::Copy => sel!(copy:),
        EditingCommand::Paste => sel!(paste:),
        EditingCommand::SelectAll => sel!(selectAll:),
    };
    let appkit = NSApplication::sharedApplication(marker);
    // SAFETY: the selector is chosen only from AppKit's fixed text editing responder actions.
    // Nil target and sender ask NSApplication to resolve the current first responder.
    Ok(unsafe { appkit.sendAction_to_from(selector, None, None) })
}
