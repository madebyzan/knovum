use super::copy;
use super::policy::{
    resolve_delivery_channel, DeliveryChannel, NotificationSpec, WindowAttentionState,
};
use super::TaskHub;
use crate::desktop::notifications;
use crate::foundation::desktop_notifications::DesktopNotificationAlert;
use crate::foundation::desktop_tasks::DesktopTask;
use crate::foundation::main_window::main_window;
use std::sync::atomic::Ordering;
use tauri::{
    window::{ProgressBarState, ProgressBarStatus},
    AppHandle, Runtime,
};

pub(super) fn progress<'a, R: Runtime>(
    app: &AppHandle<R>,
    tasks: impl Iterator<Item = &'a DesktopTask>,
) -> Result<(), String> {
    let tasks: Vec<_> = tasks.collect();
    let Some(window) = main_window(app) else {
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
    let attention = main_window(app)
        .map(|window| {
            let visible = window.is_visible().unwrap_or(false);
            let focused = window.is_focused().unwrap_or(false);
            match (visible, focused) {
                (false, _) => WindowAttentionState::Hidden,
                (true, false) => WindowAttentionState::Unfocused,
                (true, true) => WindowAttentionState::Focused,
            }
        })
        .unwrap_or(WindowAttentionState::Hidden);

    let active_space_id = hub
        .active_space_id
        .lock()
        .ok()
        .and_then(|guard| guard.clone());

    let channel = resolve_delivery_channel(
        attention,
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
            let app_handle = app.clone();
            let target = spec.target.clone();
            tauri::async_runtime::spawn_blocking(move || {
                // Notification copy never contains prompts, document contents, credentials, or raw diagnostics.
                if let Err(error) =
                    notifications::send(&app_handle, &rendered.title, &rendered.body, &target)
                {
                    log::warn!("desktop notification unavailable: {error}");
                }
            });
        }
        DeliveryChannel::InAppAlert => {
            let alert = DesktopNotificationAlert {
                kind: spec.outcome.alert_kind(spec.failed_count),
                title: rendered.title,
                body: rendered.body,
                target: spec.target.clone(),
            };
            if let Err(error) = notifications::emit_alert(app, alert) {
                log::warn!("desktop notification alert unavailable: {error}");
            }
        }
        DeliveryChannel::Suppress => {}
    }
}
