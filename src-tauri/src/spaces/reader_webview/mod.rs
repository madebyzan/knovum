use std::{fs, path::PathBuf};

use serde::Deserialize;
use tauri::{AppHandle, Manager, Url};

mod preview;

pub use preview::handle_preview_protocol;
use preview::{
    build_preview_html, clear_active_preview, preview_document_url, resolve_preview_kind,
    store_active_preview, MAX_PREVIEW_ASSET_BYTES,
};
#[cfg(test)]
use preview::{build_preview_response, AssetPreviewKind};

use super::assets::access;
use super::enrichment;
use crate::foundation::app_error::AppError;
use crate::foundation::child_webview::{
    op_failed, parse_http_url, resolve_bounds, show_at_bounds, show_or_create_child_webview,
    ChildInitialVisibility, ChildNavigationPolicy, ChildWebviewBounds, ChildWebviewRequest,
    HttpUrlSchemePolicy,
};
use crate::foundation::reader_webview::SOURCE_READER_WEBVIEW_LABEL;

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
    parse_http_url(raw, HttpUrlSchemePolicy::RequireExplicit)
}

fn validate_bounds(bounds: &ReaderWebviewBounds) -> Result<ChildWebviewBounds, AppError> {
    resolve_bounds(bounds.x, bounds.y, bounds.width, bounds.height)
}

fn show_child_webview(
    app: &AppHandle,
    target: Url,
    bounds: &ReaderWebviewBounds,
) -> Result<(), AppError> {
    let resolved = validate_bounds(bounds)?;
    show_or_create_child_webview(
        app,
        ChildWebviewRequest {
            label: SOURCE_READER_WEBVIEW_LABEL,
            target,
            bounds: resolved,
            navigation: ChildNavigationPolicy::IfChanged,
            initial_visibility: ChildInitialVisibility::Visible,
        },
        Ok,
    )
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
    let token = store_active_preview(kind, html_bytes);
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
        return webview.hide().map_err(op_failed);
    }
    let resolved = validate_bounds(&request.bounds)?;
    show_at_bounds(&webview, resolved)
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
        ReaderWebviewNavigation::Back => webview.eval("window.history.back()"),
        ReaderWebviewNavigation::Forward => webview.eval("window.history.forward()"),
        ReaderWebviewNavigation::Reload => webview.reload(),
    }
    .map_err(op_failed)
}

#[tauri::command]
pub async fn close_reader_webview(app: AppHandle) -> Result<(), AppError> {
    clear_active_preview();
    if let Some(webview) = app.get_webview(SOURCE_READER_WEBVIEW_LABEL) {
        webview.close().map_err(op_failed)?;
    }
    Ok(())
}

#[cfg(test)]
#[path = "../tests/reader_webview.rs"]
mod tests;
