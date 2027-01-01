use tauri::AppHandle;

use super::contracts::{
    FindInSpaceBrowserRequest, NavigateSpaceBrowserRequest, OpenSpaceBrowserRequest,
    SetSpaceBrowserZoomRequest, SyncSpaceBrowserRequest,
};
use crate::foundation::app_error::AppError;

#[tauri::command]
pub async fn open_space_browser(
    app: AppHandle,
    request: OpenSpaceBrowserRequest,
) -> Result<(), AppError> {
    crate::foundation::blocking::run(move || super::show_child_webview(&app, &request)).await
}

#[tauri::command]
pub async fn sync_space_browser(
    app: AppHandle,
    request: SyncSpaceBrowserRequest,
) -> Result<(), AppError> {
    crate::foundation::blocking::run(move || {
        super::sync_browser_bounds(&app, &request.tab_id, &request.bounds, request.visible)
    })
    .await
}

#[tauri::command]
pub async fn capture_space_browser_snapshot(
    app: AppHandle,
    tab_id: String,
) -> Result<Option<String>, AppError> {
    Ok(super::capture_browser_snapshot(&app, &tab_id).await)
}

#[tauri::command]
pub async fn navigate_space_browser(
    app: AppHandle,
    request: NavigateSpaceBrowserRequest,
) -> Result<(), AppError> {
    crate::foundation::blocking::run(move || {
        super::run_browser_action(&app, &request.tab_id, request.action)
    })
    .await
}

#[tauri::command]
pub async fn set_space_browser_zoom(
    app: AppHandle,
    request: SetSpaceBrowserZoomRequest,
) -> Result<(), AppError> {
    crate::foundation::blocking::run(move || {
        super::set_browser_zoom(&app, &request.tab_id, request.zoom)
    })
    .await
}

#[tauri::command]
pub async fn find_in_space_browser(
    app: AppHandle,
    request: FindInSpaceBrowserRequest,
) -> Result<(), AppError> {
    crate::foundation::blocking::run(move || {
        super::find_in_browser(&app, &request.tab_id, &request.query, request.forward)
    })
    .await
}

#[tauri::command]
pub async fn close_space_browser(app: AppHandle, tab_id: String) -> Result<(), AppError> {
    crate::foundation::blocking::run(move || super::close_child_webview(&app, &tab_id)).await
}
