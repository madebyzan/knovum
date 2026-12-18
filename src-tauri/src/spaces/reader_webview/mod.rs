use std::{fs, path::PathBuf};

use serde::Deserialize;
use tauri::{
    webview::WebviewBuilder, AppHandle, LogicalPosition, LogicalSize, Manager, Url, WebviewUrl,
};

mod preview;

pub use preview::handle_preview_protocol;
#[cfg(test)]
use preview::AssetPreviewKind;
use preview::{
    build_preview_html, clear_active_preview, preview_document_url, resolve_preview_kind,
    store_active_preview, MAX_PREVIEW_ASSET_BYTES,
};

use super::assets::access;
use super::enrichment;
use crate::foundation::app_error::AppError;
use crate::platform_os::reader_webview::SOURCE_READER_WEBVIEW_LABEL;

const MAIN_WINDOW_LABEL: &str = "main";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReaderWebviewBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ReaderWebviewNavigation {
    Back,
    Forward,
    Reload,
}

fn parse_external_http_url(raw: &str) -> Result<Url, AppError> {
    let url = Url::parse(raw.trim()).map_err(|_| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidArgument,
            "A valid HTTP(S) URL is required",
        )
    })?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidArgument,
            "Only HTTP and HTTPS URLs can be opened in the embedded reader webview",
        ));
    }
    Ok(url)
}

fn validate_bounds(
    bounds: &ReaderWebviewBounds,
) -> Result<(LogicalPosition<f64>, LogicalSize<f64>), AppError> {
    if !bounds.x.is_finite()
        || !bounds.y.is_finite()
        || !bounds.width.is_finite()
        || !bounds.height.is_finite()
    {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidArgument,
            "Reader webview bounds must be finite numbers",
        ));
    }
    Ok((
        LogicalPosition::new(bounds.x.max(0.0), bounds.y.max(0.0)),
        LogicalSize::new(bounds.width.max(1.0), bounds.height.max(1.0)),
    ))
}

fn show_child_webview(
    app: &AppHandle,
    target: Url,
    bounds: &ReaderWebviewBounds,
) -> Result<(), AppError> {
    let (position, size) = validate_bounds(bounds)?;
    if let Some(existing) = app.get_webview(SOURCE_READER_WEBVIEW_LABEL) {
        existing.set_position(position).map_err(|error| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::OperationFailed,
                error.to_string(),
            )
        })?;
        existing.set_size(size).map_err(|error| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::OperationFailed,
                error.to_string(),
            )
        })?;
        if existing.url().ok().as_ref() != Some(&target) {
            existing.navigate(target).map_err(|error| {
                AppError::new(
                    crate::foundation::app_error::AppErrorCode::OperationFailed,
                    error.to_string(),
                )
            })?;
        }
        existing.show().map_err(|error| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::OperationFailed,
                error.to_string(),
            )
        })?;
        return Ok(());
    }
    let window = app.get_window(MAIN_WINDOW_LABEL).ok_or_else(|| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::OperationFailed,
            "Main window is unavailable",
        )
    })?;
    let builder = WebviewBuilder::new(SOURCE_READER_WEBVIEW_LABEL, WebviewUrl::External(target))
        .disable_drag_drop_handler();
    window.add_child(builder, position, size).map_err(|error| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::OperationFailed,
            error.to_string(),
        )
    })?;
    Ok(())
}

#[tauri::command]
pub async fn open_reader_webview(
    app: AppHandle,
    url: String,
    bounds: ReaderWebviewBounds,
) -> Result<(), AppError> {
    let target = parse_external_http_url(&url)?;
    clear_active_preview();
    show_child_webview(&app, target, &bounds)
}

#[tauri::command]
pub async fn open_reader_asset_preview(
    app: AppHandle,
    space_id: String,
    node_id: String,
    bounds: ReaderWebviewBounds,
) -> Result<(), AppError> {
    let payload = enrichment::node_payload::load_node_content(&app, &space_id, &node_id).await?;
    let kind = resolve_preview_kind(&payload)?;
    let source = enrichment::node_payload::required_string(&payload, "assetPath")?;
    let read_app = app.clone();
    let raw_bytes = crate::foundation::blocking::run(move || {
        let canonical = access::authorize_spaces_asset(&read_app, &PathBuf::from(source))?;
        let metadata = fs::metadata(&canonical).map_err(|error| error.to_string())?;
        if metadata.len() as usize > MAX_PREVIEW_ASSET_BYTES {
            return Err("Preview asset exceeds the 16 MB limit".into());
        }
        fs::read(&canonical).map_err(|error| error.to_string())
    })
    .await?;
    let html_bytes = build_preview_html(kind, raw_bytes)?;
    let token = store_active_preview(html_bytes);
    let target = preview_document_url(&token)?;
    show_child_webview(&app, target, &bounds)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateReaderWebviewBoundsRequest {
    bounds: ReaderWebviewBounds,
    visible: bool,
}

#[tauri::command]
pub async fn update_reader_webview_bounds(
    app: AppHandle,
    request: UpdateReaderWebviewBoundsRequest,
) -> Result<(), AppError> {
    let Some(webview) = app.get_webview(SOURCE_READER_WEBVIEW_LABEL) else {
        return Ok(());
    };
    if !request.visible {
        webview.hide().map_err(|error| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::OperationFailed,
                error.to_string(),
            )
        })?;
        return Ok(());
    }
    let (position, size) = validate_bounds(&request.bounds)?;
    webview.set_position(position).map_err(|error| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::OperationFailed,
            error.to_string(),
        )
    })?;
    webview.set_size(size).map_err(|error| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::OperationFailed,
            error.to_string(),
        )
    })?;
    webview.show().map_err(|error| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::OperationFailed,
            error.to_string(),
        )
    })?;
    Ok(())
}

#[tauri::command]
pub async fn navigate_reader_webview(
    app: AppHandle,
    action: ReaderWebviewNavigation,
) -> Result<(), AppError> {
    let Some(webview) = app.get_webview(SOURCE_READER_WEBVIEW_LABEL) else {
        return Ok(());
    };
    match action {
        ReaderWebviewNavigation::Back => {
            webview.eval("window.history.back()").map_err(|error| {
                AppError::new(
                    crate::foundation::app_error::AppErrorCode::OperationFailed,
                    error.to_string(),
                )
            })?
        }
        ReaderWebviewNavigation::Forward => {
            webview.eval("window.history.forward()").map_err(|error| {
                AppError::new(
                    crate::foundation::app_error::AppErrorCode::OperationFailed,
                    error.to_string(),
                )
            })?
        }
        ReaderWebviewNavigation::Reload => webview.reload().map_err(|error| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::OperationFailed,
                error.to_string(),
            )
        })?,
    }
    Ok(())
}

#[tauri::command]
pub async fn close_reader_webview(app: AppHandle) -> Result<(), AppError> {
    clear_active_preview();
    if let Some(webview) = app.get_webview(SOURCE_READER_WEBVIEW_LABEL) {
        webview.close().map_err(|error| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::OperationFailed,
                error.to_string(),
            )
        })?;
    }
    Ok(())
}

#[cfg(test)]
#[path = "../tests/reader_webview.rs"]
mod tests;
