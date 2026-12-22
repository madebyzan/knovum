use tauri::{AppHandle, Runtime};

use super::{install_plugin_click_handler, send_via_plugin};
use crate::foundation::desktop_notifications::{
    DesktopNotificationPermission, DesktopNotificationTarget,
};

pub(super) const SETTINGS_URL: &str = "";

pub(super) fn install_click_handler(app: &AppHandle) {
    install_plugin_click_handler(app);
}

pub(super) fn permission_status() -> DesktopNotificationPermission {
    // FreeDesktop D-Bus notifications have no per-app OS permission gate.
    DesktopNotificationPermission::Unsupported
}

pub(super) fn request_permission() -> DesktopNotificationPermission {
    DesktopNotificationPermission::Unsupported
}

pub(super) fn send<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    body: &str,
    target: &DesktopNotificationTarget,
) -> Result<(), String> {
    send_via_plugin(app, title, body, target)
}
