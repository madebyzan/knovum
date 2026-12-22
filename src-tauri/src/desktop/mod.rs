use crate::foundation::app_error::AppError;
mod exit;
pub(crate) mod file_drop;
pub(crate) mod frontmost_app;
pub(crate) mod global_shortcuts;
pub(crate) mod quick_capture;
pub(crate) use exit::{AppExitDecision, AppExitRequest};
mod analytics;
mod editing;
mod locale;
pub(crate) use editing::EditingCommand;
#[cfg(target_os = "macos")]
mod menu;
mod navigation;
pub(crate) mod notifications;
mod os_chrome;
pub(crate) use crate::foundation::reader_webview::READER_PREVIEW_SCHEME;
pub(crate) use quick_capture::QUICK_CAPTURE_WINDOW_LABEL;
mod startup;
pub(crate) mod tasks;
#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
mod tray;
pub(crate) mod updater;
pub(crate) mod window;
mod window_close;
pub(crate) use window_close::WindowCloseAction;

#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuEvent};
use tauri::{plugin::TauriPlugin, AppHandle, Manager, RunEvent, Runtime, Window, WindowEvent, Wry};

const MAIN_WINDOW_LABEL: &str = "main";

#[cfg(target_os = "macos")]
pub fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    menu::build(app, crate::preferences::LocalePreference::English)
}

#[cfg(target_os = "macos")]
pub fn handle_menu_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    menu::handle_event(app, event);
}

#[tauri::command]
pub fn set_locale<R: Runtime>(
    app: AppHandle<R>,
    locale: crate::preferences::LocalePreference,
) -> Result<(), AppError> {
    locale::labels(locale)?;
    tasks::set_locale(&app, locale)?;
    os_chrome::rebuild_locale_chrome(&app, locale)?;
    Ok(())
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
#[derive(Clone, Copy, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceMenuState {
    pub workspace_active: bool,
    pub can_close: bool,
    pub can_reopen: bool,
}

#[tauri::command]
pub fn set_workspace_menu_state<R: Runtime>(
    app: AppHandle<R>,
    state: WorkspaceMenuState,
) -> Result<(), AppError> {
    os_chrome::set_workspace_menu_state(&app, state)?;
    Ok(())
}

#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]
#[derive(Clone, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrayRecentSpace {
    pub space_id: String,
    pub title: String,
}

#[tauri::command]
pub fn set_tray_recent_spaces<R: Runtime>(
    app: AppHandle<R>,
    spaces: Vec<TrayRecentSpace>,
) -> Result<(), AppError> {
    os_chrome::update_tray_recent_spaces(&app, spaces)?;
    Ok(())
}

// A synchronous command runs inline on the webview IPC callback, and revealing the hidden window
// from there re-enters the Windows WebView2 message loop and leaves the main thread unresponsive.
// The async runtime runs this command on a worker thread, so Tauri posts the window operations to
// the event loop instead.
#[tauri::command]
pub async fn open_main_window<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    let reveal = || -> Result<(), String> {
        os_chrome::ensure_tray_installed(&app, crate::preferences::LocalePreference::English)?;
        crate::desktop::window::focus_main(&app)
    };
    match reveal() {
        Ok(()) => {
            startup::settle();
            Ok(())
        }
        Err(error) => {
            startup::fail(
                &app,
                &format!("The main window could not be revealed: {error}"),
            );
            Err(AppError::new(
                crate::foundation::app_error::AppErrorCode::OperationFailed,
                error,
            ))
        }
    }
}

pub fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("desktop")
        .invoke_handler(tauri::generate_handler![
            set_locale,
            set_workspace_menu_state,
            set_tray_recent_spaces,
            open_main_window,
            analytics::track_app_started,
            exit::mark_exit_coordinator_ready,
            exit::acknowledge_app_exit_request,
            exit::decide_app_exit_request,
            startup::fail_startup,
            tasks::set_session_tasks,
            tasks::set_active_space,
            tasks::enable_task_notifications,
            tasks::disable_task_notifications,
            notifications::get_notification_permission,
            notifications::request_notification_permission,
            notifications::send_test_notification,
            notifications::open_notification_settings,
            editing::execute_editing_action,
            window_close::start_window_close,
            window_close::acknowledge_window_close,
            window_close::complete_window_close,
            updater::get_update_state,
            updater::check_for_update,
            updater::download::download_update,
            updater::download::cancel_update_download,
            updater::install_update,
            global_shortcuts::list_global_shortcuts,
            global_shortcuts::set_global_shortcut,
            global_shortcuts::reset_global_shortcut,
            quick_capture::open_quick_capture,
            quick_capture::hide_quick_capture,
            quick_capture::set_quick_capture_blur_guard,
            quick_capture::resize_quick_capture,
            quick_capture::open_captured_node
        ])
        .on_navigation(navigation::allows)
        .build()
}

pub fn handle_window_event<R: Runtime>(window: &Window<R>, event: &WindowEvent) {
    if window.label() == QUICK_CAPTURE_WINDOW_LABEL {
        quick_capture::handle_window_event(window, event);
        return;
    }
    if window.label() != MAIN_WINDOW_LABEL {
        return;
    }

    if let WindowEvent::CloseRequested { api, .. } = event {
        os_chrome::handle_main_window_close_requested(window, api);
    }
}

pub fn handle_run_event<R: Runtime>(app: &AppHandle<R>, event: &RunEvent) {
    if let RunEvent::ExitRequested { api, code, .. } = event {
        if app
            .try_state::<crate::desktop::updater::AppUpdater>()
            .is_some_and(|service| service.blocks_exit())
        {
            exit::revoke_approval();
            if *code != Some(tauri::RESTART_EXIT_CODE) {
                api.prevent_exit();
            }
            return;
        }
        if exit::take_approval() {
            return;
        }
        api.prevent_exit();
        request_app_exit(app);
        return;
    }

    os_chrome::handle_reopen_event(app, event);
}

pub(crate) fn request_app_exit<R: Runtime>(app: &AppHandle<R>) {
    exit::request(app);
}

pub(crate) fn install(app: &AppHandle) {
    notifications::install(app);
    tasks::install(app);
    global_shortcuts::install(app);
    quick_capture::install(app);
    startup::begin(app);
}

pub(crate) fn renderer_loading<R: Runtime>(app: &AppHandle<R>) {
    exit::renderer_loading();
    startup::begin(app);
}

pub(crate) fn restart_for_maintenance<R: Runtime>(app: &AppHandle<R>) -> ! {
    exit::restart(app)
}

pub(crate) fn set_maintenance_progress<R: Runtime>(
    app: &AppHandle<R>,
    progress: Option<u8>,
) -> Result<(), String> {
    tasks::maintenance(app, progress, None)
}

pub(crate) fn finish_maintenance_progress<R: Runtime>(
    app: &AppHandle<R>,
    succeeded: bool,
) -> Result<(), String> {
    tasks::maintenance(app, Some(100), Some(succeeded))
}

#[cfg(test)]
mod tests;
