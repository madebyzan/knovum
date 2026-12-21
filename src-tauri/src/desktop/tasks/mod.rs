pub(crate) mod coalescer;
pub(crate) mod copy;
mod permission;
pub(crate) mod policy;
mod presentation;
mod templates;

use crate::{
    foundation::{
        app_error::{AppError, AppErrorCode},
        desktop_tasks::{
            DesktopTask, DesktopTaskCategory, DesktopTaskState, NotificationPermissionStatus,
        },
    },
    preferences::LocalePreference,
};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_opener::OpenerExt;

pub(crate) struct TaskHub {
    groups: Mutex<HashMap<&'static str, BTreeMap<String, DesktopTask>>>,
    notifications: AtomicBool,
    active_space_id: Mutex<Option<String>>,
    coalescer: Mutex<coalescer::BatchCoalescer>,
}

impl Default for TaskHub {
    fn default() -> Self {
        Self {
            groups: Mutex::default(),
            notifications: AtomicBool::new(false),
            active_space_id: Mutex::default(),
            coalescer: Mutex::default(),
        }
    }
}

pub(crate) fn install(app: &AppHandle) {
    crate::preferences::active_locale::install(app);
    app.manage(TaskHub::default());
    presentation::install_click_handler(app);
}

pub(crate) fn set_locale<R: Runtime>(
    app: &AppHandle<R>,
    locale: LocalePreference,
) -> Result<(), String> {
    crate::preferences::active_locale::set_locale(app, locale)
}

#[tauri::command]
pub(crate) fn enable_task_notifications<R: Runtime>(app: AppHandle<R>) {
    set_task_notifications(&app, true);
}

#[tauri::command]
pub(crate) fn disable_task_notifications<R: Runtime>(app: AppHandle<R>) {
    set_task_notifications(&app, false);
    if let Ok(mut coalescer) = app.state::<TaskHub>().coalescer.lock() {
        coalescer.clear();
    }
}

#[tauri::command]
pub(crate) fn set_notification_active_space<R: Runtime>(
    app: AppHandle<R>,
    space_id: Option<String>,
) {
    if let Ok(mut guard) = app.state::<TaskHub>().active_space_id.lock() {
        *guard = space_id.filter(|value| !value.is_empty());
    }
}

#[tauri::command]
pub(crate) async fn get_task_notification_permission(
) -> Result<NotificationPermissionStatus, AppError> {
    tauri::async_runtime::spawn_blocking(permission::status)
        .await
        .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))
}

#[tauri::command]
pub(crate) async fn request_task_notification_permission(
) -> Result<NotificationPermissionStatus, AppError> {
    tauri::async_runtime::spawn_blocking(permission::request)
        .await
        .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))
}

#[tauri::command]
pub(crate) async fn send_test_task_notification<R: Runtime>(
    app: AppHandle<R>,
) -> Result<(), AppError> {
    let status = tauri::async_runtime::spawn_blocking(permission::status)
        .await
        .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))?;
    if status == NotificationPermissionStatus::Denied {
        return Err(AppError::new(
            AppErrorCode::OperationFailed,
            "Desktop notification permission is denied in system settings",
        ));
    }
    presentation::send_test(&app)
        .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error))
}

#[tauri::command]
pub(crate) fn open_notification_settings<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    let url = permission::settings_url();
    if url.is_empty() {
        return Ok(());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| AppError::new(AppErrorCode::OperationFailed, error.to_string()))
}

fn set_task_notifications<R: Runtime>(app: &AppHandle<R>, enabled: bool) {
    app.state::<TaskHub>()
        .notifications
        .store(enabled, Ordering::SeqCst);
}

#[tauri::command]
pub(crate) fn set_session_tasks<R: Runtime>(
    app: AppHandle<R>,
    tasks: Vec<DesktopTask>,
) -> Result<(), AppError> {
    if tasks.len() > 1000 {
        return Err("too many session tasks".into());
    }
    for task in &tasks {
        if task.id.is_empty()
            || task.id.len() > 128
            || task.progress.is_some_and(|value| value > 100)
            || task.started_at < 0
        {
            return Err("invalid session task projection".into());
        }
    }
    publish(&app, "session", tasks).map_err(Into::into)
}

pub(crate) fn publish<R: Runtime>(
    app: &AppHandle<R>,
    owner: &'static str,
    tasks: Vec<DesktopTask>,
) -> Result<(), String> {
    let hub = app.state::<TaskHub>();
    let now_ms = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let mut to_dispatch = Vec::new();
    let merged = {
        let mut groups = hub
            .groups
            .lock()
            .map_err(|_| "desktop task state is unavailable")?;
        let next: BTreeMap<_, _> = tasks
            .into_iter()
            .map(|task| (task.id.clone(), task))
            .collect();
        if let Some(previous) = groups.get(owner) {
            let mut coalescer = hub
                .coalescer
                .lock()
                .map_err(|_| "desktop task coalescer is unavailable")?;
            for (id, task) in &next {
                let rust_owned = owner == "session"
                    && groups
                        .iter()
                        .any(|(group, tasks)| *group != "session" && tasks.contains_key(id));
                if rust_owned {
                    continue;
                }
                let outcome = policy::classify_transition(previous.get(id), task);
                match outcome {
                    policy::TransitionOutcome::AccumulateBatch => coalescer.record(task),
                    policy::TransitionOutcome::NotifyAttention
                    | policy::TransitionOutcome::NotifySingle => {
                        if let Some(spec) = policy::build_single_spec(task, outcome, now_ms) {
                            to_dispatch.push(spec);
                        }
                    }
                    policy::TransitionOutcome::Ignore => {}
                }
            }
        }
        groups.insert(owner, next);
        let mut merged = groups.get("session").cloned().unwrap_or_default();
        for (_, tasks) in groups.iter().filter(|(owner, _)| **owner != "session") {
            merged.extend(tasks.clone());
        }
        let active_batch_keys: HashSet<&str> = merged
            .values()
            .filter(|task| {
                matches!(
                    task.state,
                    DesktopTaskState::Queued | DesktopTaskState::Running
                )
            })
            .filter_map(|task| task.batch_key.as_deref())
            .collect();
        if let Ok(mut coalescer) = hub.coalescer.lock() {
            to_dispatch.extend(coalescer.drain_completed(&active_batch_keys, now_ms));
        }
        merged
    };

    for spec in &to_dispatch {
        presentation::dispatch(app, &hub, spec);
    }

    presentation::progress(
        app,
        merged.values().filter(|task| {
            matches!(
                task.state,
                DesktopTaskState::Queued | DesktopTaskState::Running
            )
        }),
    )
}

pub(crate) fn maintenance<R: Runtime>(
    app: &AppHandle<R>,
    progress: Option<u8>,
    outcome: Option<bool>,
) -> Result<(), String> {
    let hub = app.state::<TaskHub>();
    let previous_start = hub
        .groups
        .lock()
        .map_err(|_| "desktop task state is unavailable")?
        .get("maintenance")
        .and_then(|tasks| tasks.get("data-maintenance"))
        .map(|task| task.started_at);
    let started_at = match previous_start {
        Some(value) => value,
        None => crate::foundation::clock::unix_time_millis()?,
    };
    let state = match outcome {
        None => DesktopTaskState::Running,
        Some(true) => DesktopTaskState::Succeeded,
        Some(false) => DesktopTaskState::Failed,
    };
    publish(
        app,
        "maintenance",
        vec![DesktopTask {
            id: "data-maintenance".into(),
            state,
            progress,
            started_at,
            category: DesktopTaskCategory::DataMaintenance,
            space_id: None,
            space_title: None,
            node_id: None,
            conversation_id: None,
            batch_key: None,
        }],
    )
}
