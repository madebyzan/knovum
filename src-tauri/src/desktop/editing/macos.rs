use std::ffi::c_void;

use objc2::{rc::Retained, sel, MainThreadMarker};
use objc2_app_kit::NSApplication;
use tauri::{AppHandle, Runtime, Webview, Window};

use super::EditingCommand;
use crate::foundation::app_error::{AppError, AppErrorCode};

pub(super) async fn execute_editing_action<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    command: EditingCommand,
) -> Result<bool, AppError> {
    let caller_window = webview.window();
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = sender.send(perform(&caller_window, command));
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

fn perform<R: Runtime>(
    caller_window: &Window<R>,
    command: EditingCommand,
) -> Result<bool, AppError> {
    let marker = MainThreadMarker::new().ok_or_else(|| {
        AppError::new(
            AppErrorCode::Internal,
            "Editing command is not running on the AppKit main thread",
        )
    })?;
    let caller_ns_window = caller_window.ns_window().map_err(|error| {
        AppError::new(
            AppErrorCode::OperationFailed,
            format!("Unable to resolve invoking window for editing command: {error}"),
        )
    })?;
    let appkit = NSApplication::sharedApplication(marker);
    // Only the window that currently owns AppKit key focus may dispatch first-responder editing
    // actions, preventing hidden or background windows from mutating another window's input.
    let Some(key_window) = appkit.keyWindow() else {
        return Ok(false);
    };
    if Retained::as_ptr(&key_window).cast::<c_void>() != caller_ns_window.cast_const() {
        return Ok(false);
    }
    let selector = match command {
        EditingCommand::Undo => sel!(undo:),
        EditingCommand::Redo => sel!(redo:),
        EditingCommand::Cut => sel!(cut:),
        EditingCommand::Copy => sel!(copy:),
        EditingCommand::Paste => sel!(paste:),
        EditingCommand::SelectAll => sel!(selectAll:),
    };
    // SAFETY: the selector is chosen only from AppKit's fixed text editing responder actions.
    // Nil target and sender ask NSApplication to resolve the current first responder on the
    // verified key window.
    Ok(unsafe { appkit.sendAction_to_from(selector, None, None) })
}
