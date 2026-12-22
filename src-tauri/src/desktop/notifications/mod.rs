#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
pub(crate) mod test_copy;
#[cfg(target_os = "windows")]
mod windows;

use std::path::Path;

use crate::foundation::{
    app_error::{AppError, AppErrorCode},
    desktop_notifications::{
        DesktopNotificationAlert, DesktopNotificationPermission, DesktopNotificationTarget,
    },
    tauri_events::{NOTIFICATION_ALERT, NOTIFICATION_NAVIGATE},
};
use tauri::{AppHandle, Emitter, Runtime};
#[cfg(not(target_os = "macos"))]
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

#[cfg(not(target_os = "macos"))]
const TARGET_EXTRA_KEY: &str = "target";

/// Returns true only when `exe_path` lives inside a genuine macOS `.app` bundle
/// (`<AppName>.app/Contents/MacOS/<binary>`). Unbundled binaries (such as `target/debug/knovum`)
/// may embed `__TEXT,__info_plist`, yet LaunchServices provides no bundle proxy for them.
pub(crate) fn is_app_bundle_exe_path(exe_path: &Path) -> bool {
    let Some(macos_dir) = exe_path.parent() else {
        return false;
    };
    let Some(contents_dir) = macos_dir.parent() else {
        return false;
    };
    let Some(bundle_dir) = contents_dir.parent() else {
        return false;
    };
    macos_dir.file_name().and_then(|name| name.to_str()) == Some("MacOS")
        && contents_dir.file_name().and_then(|name| name.to_str()) == Some("Contents")
        && bundle_dir.extension().and_then(|ext| ext.to_str()) == Some("app")
}

pub(crate) fn install(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    macos::install_click_handler(app);
    #[cfg(target_os = "windows")]
    windows::install_click_handler(app);
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    linux::install_click_handler(app);
}

pub(crate) fn permission_status(app_identifier: &str) -> DesktopNotificationPermission {
    #[cfg(target_os = "macos")]
    {
        let _ = app_identifier;
        macos::permission_status()
    }
    #[cfg(target_os = "windows")]
    {
        windows::permission_status(app_identifier)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = app_identifier;
        linux::permission_status()
    }
}

pub(crate) fn request_permission(app_identifier: &str) -> DesktopNotificationPermission {
    #[cfg(target_os = "macos")]
    {
        let _ = app_identifier;
        macos::request_permission()
    }
    #[cfg(target_os = "windows")]
    {
        windows::request_permission(app_identifier)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = app_identifier;
        linux::request_permission()
    }
}

pub(crate) fn settings_url() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        macos::SETTINGS_URL
    }
    #[cfg(target_os = "windows")]
    {
        windows::SETTINGS_URL
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        linux::SETTINGS_URL
    }
}

pub(crate) fn send<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    body: &str,
    target: &DesktopNotificationTarget,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let _ = app;
        macos::send(title, body, target)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send(app, title, body, target)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        linux::send(app, title, body, target)
    }
}

pub(crate) fn emit_alert<R: Runtime>(
    app: &AppHandle<R>,
    alert: DesktopNotificationAlert,
) -> Result<(), String> {
    app.emit_to("main", NOTIFICATION_ALERT, alert)
        .map_err(|error| error.to_string())
}

pub(crate) fn activate_target<R: Runtime>(app: &AppHandle<R>, target: DesktopNotificationTarget) {
    if let Err(error) = crate::desktop::window::focus_main(app) {
        log::warn!("failed to focus main window from notification click: {error}");
    }
    if let Err(error) = app.emit_to("main", NOTIFICATION_NAVIGATE, target) {
        log::warn!("failed to emit notification navigation event: {error}");
    }
}

#[cfg(not(target_os = "macos"))]
pub(super) fn install_plugin_click_handler(app: &AppHandle) {
    let handle = app.clone();
    if let Err(error) = app.notification().on_action(move |performed| {
        let target = performed
            .notification()
            .and_then(|item| item.extra().get(TARGET_EXTRA_KEY))
            .and_then(|value| {
                serde_json::from_value::<DesktopNotificationTarget>(value.clone()).ok()
            })
            .unwrap_or_default();
        activate_target(&handle, target);
    }) {
        log::warn!("desktop notification click handler unavailable: {error}");
    }
}

#[cfg(not(target_os = "macos"))]
pub(super) fn send_via_plugin<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    body: &str,
    target: &DesktopNotificationTarget,
) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .extra(TARGET_EXTRA_KEY, target)
        .show()
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn get_notification_permission<R: Runtime>(
    app: AppHandle<R>,
) -> Result<DesktopNotificationPermission, AppError> {
    let identifier = app.config().identifier.clone();
    tauri::async_runtime::spawn_blocking(move || permission_status(&identifier))
        .await
        .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))
}

#[tauri::command]
pub(crate) async fn request_notification_permission<R: Runtime>(
    app: AppHandle<R>,
) -> Result<DesktopNotificationPermission, AppError> {
    let identifier = app.config().identifier.clone();
    tauri::async_runtime::spawn_blocking(move || request_permission(&identifier))
        .await
        .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))
}

#[tauri::command]
pub(crate) async fn send_test_notification<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    let identifier = app.config().identifier.clone();
    let status = tauri::async_runtime::spawn_blocking(move || {
        let current = permission_status(&identifier);
        if current == DesktopNotificationPermission::NotDetermined {
            request_permission(&identifier)
        } else {
            current
        }
    })
    .await
    .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))?;

    match status {
        DesktopNotificationPermission::Denied => {
            return Err(AppError::new(
                AppErrorCode::OperationFailed,
                "Desktop notification permission is denied in system settings",
            ));
        }
        DesktopNotificationPermission::Unsupported => {
            return Err(AppError::new(
                AppErrorCode::OperationFailed,
                "System notifications are unavailable in this runtime environment",
            ));
        }
        DesktopNotificationPermission::NotDetermined => {
            return Err(AppError::new(
                AppErrorCode::OperationFailed,
                "Desktop notification permission has not been granted yet",
            ));
        }
        DesktopNotificationPermission::Granted => {}
    }

    let locale = crate::preferences::active_locale::current_locale(&app);
    let (title, body) = test_copy::for_locale(locale);
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        send(&handle, title, body, &DesktopNotificationTarget::default())
    })
    .await
    .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))?
    .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error))
}

#[tauri::command]
pub(crate) fn open_notification_settings<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    let url = settings_url();
    if url.is_empty() {
        return Ok(());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))
}
