use tauri::{AppHandle, CloseRequestApi, Manager, RunEvent, Runtime, Window};

use super::super::{TrayRecentSpace, WorkspaceMenuState};
use crate::preferences::LocalePreference;

pub(in super::super) fn rebuild_locale_chrome<R: Runtime>(
    _app: &AppHandle<R>,
    _locale: LocalePreference,
) -> Result<(), String> {
    Ok(())
}

pub(in super::super) fn set_workspace_menu_state<R: Runtime>(
    _app: &AppHandle<R>,
    _state: WorkspaceMenuState,
) -> Result<(), String> {
    Ok(())
}

pub(in super::super) fn update_tray_recent_spaces<R: Runtime>(
    _app: &AppHandle<R>,
    _spaces: Vec<TrayRecentSpace>,
) -> Result<(), String> {
    Ok(())
}

pub(in super::super) fn ensure_tray_installed<R: Runtime>(
    _app: &AppHandle<R>,
    _locale: LocalePreference,
) -> Result<(), String> {
    Ok(())
}

pub(in super::super) fn handle_main_window_close_requested<R: Runtime>(
    window: &Window<R>,
    _api: &CloseRequestApi,
) {
    window.app_handle().exit(0);
}

pub(in super::super) fn handle_reopen_event<R: Runtime>(_app: &AppHandle<R>, _event: &RunEvent) {}
