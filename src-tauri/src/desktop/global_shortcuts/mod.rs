pub(crate) mod contracts;
mod router;

use std::sync::Arc;

use tauri::{AppHandle, Manager, Runtime, State, Wry};

pub(crate) use contracts::{GlobalShortcutAction, GlobalShortcutStatus};
pub(crate) use router::GlobalShortcutRouter;

use crate::foundation::app_error::{AppError, AppResult};

pub(crate) struct GlobalShortcutDispatcher(
    pub(crate) fn(&AppHandle<Wry>, GlobalShortcutAction, bool),
);

#[cfg(knovum_supported_desktop)]
pub(crate) fn plugin() -> tauri::plugin::TauriPlugin<Wry> {
    use tauri_plugin_global_shortcut::ShortcutState;

    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            let pressed = matches!(event.state, ShortcutState::Pressed);
            let Some(router) = app.try_state::<Arc<GlobalShortcutRouter>>() else {
                return;
            };
            let Some(action) = router.action_for_shortcut(shortcut) else {
                return;
            };
            if let Some(dispatcher) = app.try_state::<GlobalShortcutDispatcher>() {
                (dispatcher.0)(app, action, pressed);
            }
        })
        .build()
}

pub(crate) fn install(app: &AppHandle<Wry>) {
    let router = Arc::new(GlobalShortcutRouter::new());
    for action in GlobalShortcutAction::ALL {
        router.register_shortcut(app, action, action.default_shortcut());
    }
    app.manage(router);
}

pub(crate) fn current_shortcut<R: Runtime>(
    app: &AppHandle<R>,
    action: GlobalShortcutAction,
) -> String {
    app.try_state::<Arc<GlobalShortcutRouter>>()
        .map(|router| router.shortcut_for(action))
        .unwrap_or_else(|| action.default_shortcut().to_string())
}

#[tauri::command]
pub(crate) fn list_global_shortcuts(
    router: State<'_, Arc<GlobalShortcutRouter>>,
) -> AppResult<Vec<GlobalShortcutStatus>> {
    Ok(router.list_statuses())
}

#[tauri::command]
pub(crate) fn set_global_shortcut<R: Runtime>(
    app: AppHandle<R>,
    router: State<'_, Arc<GlobalShortcutRouter>>,
    action: GlobalShortcutAction,
    shortcut: String,
) -> AppResult<GlobalShortcutStatus> {
    if shortcut.trim().is_empty() {
        return Err(AppError::invalid("Shortcut cannot be empty"));
    }
    Ok(router.register_shortcut(&app, action, &shortcut))
}

#[tauri::command]
pub(crate) fn reset_global_shortcut<R: Runtime>(
    app: AppHandle<R>,
    router: State<'_, Arc<GlobalShortcutRouter>>,
    action: GlobalShortcutAction,
) -> AppResult<GlobalShortcutStatus> {
    Ok(router.register_shortcut(&app, action, action.default_shortcut()))
}
