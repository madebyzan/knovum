use tauri::{AppHandle, CloseRequestApi, Manager, RunEvent, Runtime, Window};

use super::super::{tray, window_close, TrayRecentSpace, WorkspaceMenuState};
use crate::preferences::LocalePreference;

pub(in super::super) fn rebuild_locale_chrome<R: Runtime>(
    app: &AppHandle<R>,
    locale: LocalePreference,
) -> Result<(), String> {
    tray::rebuild(app, locale).map_err(|error| error.to_string())
}

pub(in super::super) fn set_workspace_menu_state<R: Runtime>(
    _app: &AppHandle<R>,
    _state: WorkspaceMenuState,
) -> Result<(), String> {
    Ok(())
}

pub(in super::super) fn update_tray_recent_spaces<R: Runtime>(
    app: &AppHandle<R>,
    spaces: Vec<TrayRecentSpace>,
) -> Result<(), String> {
    tray::update_recent_spaces(app, spaces).map_err(|error| error.to_string())
}

pub(in super::super) fn ensure_tray_installed<R: Runtime>(
    app: &AppHandle<R>,
    locale: LocalePreference,
) -> Result<(), String> {
    tray::ensure_installed(app, locale).map_err(|error| error.to_string())
}

pub(in super::super) fn handle_main_window_close_requested<R: Runtime>(
    window: &Window<R>,
    api: &CloseRequestApi,
) {
    api.prevent_close();
    window_close::request(window.app_handle());
}

pub(in super::super) fn handle_reopen_event<R: Runtime>(_app: &AppHandle<R>, _event: &RunEvent) {}
