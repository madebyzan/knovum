use super::copy;
use super::policy::{resolve_delivery_channel, DeliveryChannel, NotificationSpec};
use super::TaskHub;
use crate::foundation::desktop_tasks::{
    DesktopTask, DesktopTaskNavigation, DesktopTaskNotificationEvent,
};
use crate::foundation::tauri_events::{
    DESKTOP_TASK_NOTIFICATION_ACTIVATED, DESKTOP_TASK_NOTIFICATION_IN_APP,
};
use std::sync::atomic::Ordering;
use tauri::{
    window::{ProgressBarState, ProgressBarStatus},
    AppHandle, Emitter, Manager, Runtime,
};
use tauri_plugin_notification::NotificationExt;

const NAVIGATION_EXTRA_KEY: &str = "navigation";

pub(super) fn install_click_handler(app: &AppHandle) {
    let handle = app.clone();
    if let Err(error) = app.notification().on_action(move |performed| {
        let navigation = performed
            .notification()
            .and_then(|item| item.extra().get(NAVIGATION_EXTRA_KEY))
            .and_then(|value| serde_json::from_value::<DesktopTaskNavigation>(value.clone()).ok())
            .unwrap_or_default();

        if let Err(error) = crate::desktop::window::focus_main(&handle) {
            log::warn!("failed to focus main window from notification click: {error}");
        }
        if let Err(error) = handle.emit_to("main", DESKTOP_TASK_NOTIFICATION_ACTIVATED, navigation)
        {
            log::warn!("failed to emit notification activation event: {error}");
        }
    }) {
        log::warn!("desktop notification click handler unavailable: {error}");
    }
}

pub(super) fn progress<'a, R: Runtime>(
    app: &AppHandle<R>,
    tasks: impl Iterator<Item = &'a DesktopTask>,
) -> Result<(), String> {
    let tasks: Vec<_> = tasks.collect();
    let Some(window) = app.get_webview_window("main") else {
        return Err("main window is unavailable".into());
    };
    let (status, progress) = if tasks.is_empty() {
        (ProgressBarStatus::None, None)
    } else if tasks.iter().any(|task| task.progress.is_none()) {
        (ProgressBarStatus::Indeterminate, None)
    } else {
        let sum: u64 = tasks
            .iter()
            .filter_map(|task| task.progress.map(u64::from))
            .sum();
        (ProgressBarStatus::Normal, Some(sum / tasks.len() as u64))
    };
    window
        .set_progress_bar(ProgressBarState {
            status: Some(status),
            progress,
        })
        .map_err(|error| error.to_string())
}

pub(super) fn dispatch<R: Runtime>(app: &AppHandle<R>, hub: &TaskHub, spec: &NotificationSpec) {
    if !hub.notifications.load(Ordering::SeqCst) {
        return;
    }
    let (window_visible, window_focused) = app
        .get_webview_window("main")
        .map(|window| {
            (
                window.is_visible().unwrap_or(false),
                window.is_focused().unwrap_or(false),
            )
        })
        .unwrap_or((false, false));

    let active_space_id = hub
        .active_space_id
        .lock()
        .ok()
        .and_then(|guard| guard.clone());

    let channel = resolve_delivery_channel(
        window_visible,
        window_focused,
        active_space_id.as_deref(),
        spec.space_id.as_deref(),
    );
    if channel == DeliveryChannel::Suppress {
        return;
    }

    let locale = crate::preferences::active_locale::current_locale(app);
    let rendered = copy::render(locale, spec);

    match channel {
        DeliveryChannel::OsNotification => {
            show_os_notification(app, &rendered.title, &rendered.body, &spec.navigation);
        }
        DeliveryChannel::InAppToast => {
            let event = DesktopTaskNotificationEvent {
                kind: spec.kind,
                category: spec.category,
                title: rendered.title,
                body: rendered.body,
                navigation: spec.navigation.clone(),
            };
            if let Err(error) = app.emit_to("main", DESKTOP_TASK_NOTIFICATION_IN_APP, event) {
                log::warn!("in-app task notification event unavailable: {error}");
            }
        }
        DeliveryChannel::Suppress => {}
    }
}

pub(super) fn send_test<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let locale = crate::preferences::active_locale::current_locale(app);
    let rendered = copy::render_test(locale);
    let navigation = DesktopTaskNavigation::default();
    app.notification()
        .builder()
        .title(&rendered.title)
        .body(&rendered.body)
        .extra(NAVIGATION_EXTRA_KEY, navigation)
        .show()
        .map_err(|error| error.to_string())
}

fn show_os_notification<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    body: &str,
    navigation: &DesktopTaskNavigation,
) {
    // Notification copy never contains prompts, document contents, credentials, or raw diagnostics.
    if let Err(error) = app
        .notification()
        .builder()
        .title(title)
        .body(body)
        .extra(NAVIGATION_EXTRA_KEY, navigation)
        .show()
    {
        log::warn!("desktop notification unavailable: {error}");
    }
}
