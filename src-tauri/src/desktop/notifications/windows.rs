use tauri::{AppHandle, Runtime};
use windows::core::HSTRING;
use windows::UI::Notifications::{NotificationSetting, ToastNotificationManager};

use super::{install_plugin_click_handler, send_via_plugin};
use crate::foundation::desktop_notifications::{
    DesktopNotificationPermission, DesktopNotificationTarget,
};

pub(super) const SETTINGS_URL: &str = "ms-settings:notifications";

pub(super) fn install_click_handler(app: &AppHandle) {
    install_plugin_click_handler(app);
}

pub(super) fn permission_status(app_identifier: &str) -> DesktopNotificationPermission {
    if app_identifier.is_empty() {
        return DesktopNotificationPermission::Unsupported;
    }
    let app_id = HSTRING::from(app_identifier);
    let Ok(notifier) = ToastNotificationManager::CreateToastNotifierWithId(&app_id) else {
        return DesktopNotificationPermission::Unsupported;
    };
    match notifier.Setting() {
        Ok(NotificationSetting::Enabled) => DesktopNotificationPermission::Granted,
        Ok(
            NotificationSetting::DisabledForApplication
            | NotificationSetting::DisabledForUser
            | NotificationSetting::DisabledByGroupPolicy
            | NotificationSetting::DisabledByManifest,
        ) => DesktopNotificationPermission::Denied,
        _ => DesktopNotificationPermission::Unsupported,
    }
}

pub(super) fn request_permission(app_identifier: &str) -> DesktopNotificationPermission {
    // Windows toast notifications are opt-out in Settings rather than prompted at runtime.
    permission_status(app_identifier)
}

pub(super) fn send<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    body: &str,
    target: &DesktopNotificationTarget,
) -> Result<(), String> {
    send_via_plugin(app, title, body, target)
}
