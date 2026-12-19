pub(crate) mod contracts;
mod state;
mod window;

use tauri::{AppHandle, Emitter, Manager, Runtime, State, Window, WindowEvent};

pub(crate) use contracts::{
    BlurGuardState, QuickCaptureHideFocus, QuickCaptureNavigatePayload, QuickCaptureOpenedPayload,
};
pub(crate) use window::QUICK_CAPTURE_WINDOW_LABEL;

use crate::desktop::frontmost_app;
use crate::desktop::global_shortcuts::{self, GlobalShortcutAction};
use crate::foundation::{
    app_error::{AppError, AppErrorCode, AppResult},
    tauri_events::{QUICK_CAPTURE_NAVIGATE, QUICK_CAPTURE_OPENED},
};
use state::QuickCaptureState;

pub(crate) fn install<R: Runtime>(app: &AppHandle<R>) {
    app.manage(QuickCaptureState::new());
    if let Err(error) = window::ensure_window(app) {
        log::warn!("failed to pre-warm quick-capture window: {error}");
    }
}

pub(crate) fn toggle<R: Runtime>(app: &AppHandle<R>) {
    let is_visible = app
        .get_webview_window(QUICK_CAPTURE_WINDOW_LABEL)
        .and_then(|win| win.is_visible().ok())
        .unwrap_or(false);
    if is_visible {
        hide(app, true);
    } else if let Err(error) = show(app) {
        log::error!("failed to open quick-capture window: {error}");
    }
}

pub(crate) fn show<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let win = window::ensure_window(app)?;
    let was_visible = win.is_visible().unwrap_or(false);
    let captured = frontmost_app::capture_external();
    let source_app_name = if let Some(qc_state) = app.try_state::<QuickCaptureState>() {
        if !was_visible || captured.is_some() {
            qc_state.set_source_app(captured);
        }
        qc_state.source_app_name()
    } else {
        captured.map(|item| item.display_name().to_string())
    };

    window::position_on_cursor_monitor(app, &win);
    win.show().map_err(|error| error.to_string())?;
    win.set_focus().map_err(|error| error.to_string())?;

    let payload = QuickCaptureOpenedPayload {
        source_app: source_app_name,
        shortcut: global_shortcuts::current_shortcut(app, GlobalShortcutAction::QuickCapture),
    };
    let _ = app.emit_to(QUICK_CAPTURE_WINDOW_LABEL, QUICK_CAPTURE_OPENED, payload);
    Ok(())
}

pub(crate) fn hide<R: Runtime>(app: &AppHandle<R>, restore_focus: bool) {
    if let Some(win) = app.get_webview_window(QUICK_CAPTURE_WINDOW_LABEL) {
        if let Err(error) = win.hide() {
            log::warn!("failed to hide quick-capture window: {error}");
        }
    }
    let previous = app
        .try_state::<QuickCaptureState>()
        .and_then(|qc_state| qc_state.take_source_app());
    if restore_focus {
        if let Some(target) = previous {
            target.restore_focus();
        }
    }
}

pub(crate) fn navigate_main<R: Runtime>(
    app: &AppHandle<R>,
    payload: QuickCaptureNavigatePayload,
) -> Result<(), String> {
    hide(app, false);
    crate::desktop::window::focus_main(app)?;
    app.emit_to("main", QUICK_CAPTURE_NAVIGATE, payload)
        .map_err(|error| error.to_string())
}

pub(crate) fn handle_window_event<R: Runtime>(window: &Window<R>, event: &WindowEvent) {
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide(window.app_handle(), true);
        }
        WindowEvent::Focused(false) => {
            let guarded = window
                .app_handle()
                .try_state::<QuickCaptureState>()
                .is_some_and(|qc_state| qc_state.is_blur_guarded());
            if !guarded {
                hide(window.app_handle(), false);
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub(crate) async fn open_quick_capture<R: Runtime>(app: AppHandle<R>) -> AppResult<()> {
    show(&app).map_err(|error| AppError::new(AppErrorCode::OperationFailed, error))
}

#[tauri::command]
pub(crate) async fn hide_quick_capture<R: Runtime>(
    app: AppHandle<R>,
    focus: QuickCaptureHideFocus,
) -> AppResult<()> {
    hide(&app, matches!(focus, QuickCaptureHideFocus::Restore));
    Ok(())
}

#[tauri::command]
pub(crate) fn set_quick_capture_blur_guard(
    state: State<'_, QuickCaptureState>,
    blur_guard: BlurGuardState,
) -> AppResult<()> {
    state.set_blur_guarded(matches!(blur_guard, BlurGuardState::Active));
    Ok(())
}

#[tauri::command]
pub(crate) async fn resize_quick_capture<R: Runtime>(
    app: AppHandle<R>,
    height_px: f64,
) -> AppResult<()> {
    if let Some(win) = app.get_webview_window(QUICK_CAPTURE_WINDOW_LABEL) {
        window::resize(&win, height_px)
            .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error))?;
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn open_captured_node<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
    node_id: Option<String>,
) -> AppResult<()> {
    navigate_main(
        &app,
        QuickCaptureNavigatePayload {
            space_id: Some(space_id),
            node_id,
            open_inbox: false,
        },
    )
    .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error))
}
