use tauri::{
    webview::{PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Url, WebviewUrl,
};

use super::requests::{
    EmbeddedPublishBounds, EmbeddedPublishBrowserAction, EmbeddedPublishBrowserUpdate,
};
use crate::foundation::tauri_events::EMBEDDED_PUBLISH_BROWSER_UPDATED;

const MAIN_WINDOW_LABEL: &str = "main";
const MIN_BROWSER_ZOOM: f64 = 0.5;
const MAX_BROWSER_ZOOM: f64 = 2.0;

pub(crate) fn embedded_label(tab_id: &str) -> String {
    let clean: String = tab_id
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .take(36)
        .collect();
    format!(
        "{}{}",
        crate::foundation::reader_webview::PUBLISH_DOCK_WEBVIEW_PREFIX,
        if clean.is_empty() { "tab" } else { &clean }
    )
}

fn emit_browser_update(app: &AppHandle, update: EmbeddedPublishBrowserUpdate) {
    let _ = app.emit(EMBEDDED_PUBLISH_BROWSER_UPDATED, &update);
}

fn parse_http_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    let with_scheme = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_owned()
    } else {
        format!("https://{trimmed}")
    };
    let parsed =
        Url::parse(&with_scheme).map_err(|_| "A valid HTTP(S) URL is required".to_owned())?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err("Only HTTP and HTTPS URLs are supported".to_owned());
    }
    Ok(parsed)
}

fn resolve_bounds(
    bounds: &EmbeddedPublishBounds,
) -> Result<(LogicalPosition<f64>, LogicalSize<f64>), String> {
    if !bounds.x.is_finite()
        || !bounds.y.is_finite()
        || !bounds.width.is_finite()
        || !bounds.height.is_finite()
    {
        return Err("Browser bounds must be finite numbers".to_owned());
    }
    Ok((
        LogicalPosition::new(bounds.x.max(0.0), bounds.y.max(0.0)),
        LogicalSize::new(bounds.width.max(1.0), bounds.height.max(1.0)),
    ))
}

#[cfg(target_os = "macos")]
fn dock_store_identifier() -> [u8; 16] {
    *b"knovum-pub-dock1"
}

pub(crate) fn show_child_webview(
    app: &AppHandle,
    tab_id: &str,
    raw_url: &str,
    bounds: &EmbeddedPublishBounds,
) -> Result<(), String> {
    let target = parse_http_url(raw_url)?;
    let (position, size) = resolve_bounds(bounds)?;
    let label = embedded_label(tab_id);

    if let Some(existing) = app.get_webview(&label) {
        existing.set_position(position).map_err(|e| e.to_string())?;
        existing.set_size(size).map_err(|e| e.to_string())?;
        if existing.url().ok().as_ref() != Some(&target) {
            existing.navigate(target).map_err(|e| e.to_string())?;
        }
        existing.show().map_err(|e| e.to_string())?;
        return Ok(());
    }

    let window = app
        .get_window(MAIN_WINDOW_LABEL)
        .ok_or_else(|| "Main window is unavailable".to_owned())?;
    let load_tab_id = tab_id.to_owned();
    let title_tab_id = tab_id.to_owned();
    let nav_tab_id = tab_id.to_owned();
    let nav_app = app.clone();
    let mut builder = WebviewBuilder::new(&label, WebviewUrl::External(target))
        .disable_drag_drop_handler()
        .on_page_load(move |webview, payload| {
            emit_browser_update(
                webview.app_handle(),
                EmbeddedPublishBrowserUpdate {
                    tab_id: load_tab_id.clone(),
                    url: Some(payload.url().to_string()),
                    title: None,
                    loading: Some(matches!(payload.event(), PageLoadEvent::Started)),
                },
            );
        })
        .on_document_title_changed(move |webview, title| {
            emit_browser_update(
                webview.app_handle(),
                EmbeddedPublishBrowserUpdate {
                    tab_id: title_tab_id.clone(),
                    url: webview.url().ok().map(|u| u.to_string()),
                    title: Some(title),
                    loading: None,
                },
            );
        })
        .on_navigation(move |url| {
            let is_http = matches!(url.scheme(), "http" | "https");
            if is_http {
                emit_browser_update(
                    &nav_app,
                    EmbeddedPublishBrowserUpdate {
                        tab_id: nav_tab_id.clone(),
                        url: Some(url.to_string()),
                        title: None,
                        loading: None,
                    },
                );
            }
            is_http || url.scheme() == "about"
        });

    #[cfg(target_os = "macos")]
    {
        builder = builder.data_store_identifier(dock_store_identifier());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let profile_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("publish-profiles")
            .join("dock");
        let _ = std::fs::create_dir_all(&profile_dir);
        builder = builder.data_directory(profile_dir);
    }

    window
        .add_child(builder, position, size)
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub(crate) fn sync_embedded_bounds(
    app: &AppHandle,
    tab_id: &str,
    bounds: &EmbeddedPublishBounds,
) -> Result<(), String> {
    let label = embedded_label(tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    let (position, size) = resolve_bounds(bounds)?;
    webview.set_position(position).map_err(|e| e.to_string())?;
    webview.set_size(size).map_err(|e| e.to_string())?;
    webview.show().map_err(|e| e.to_string())?;
    Ok(())
}

pub(crate) fn run_browser_action(
    app: &AppHandle,
    tab_id: &str,
    action: EmbeddedPublishBrowserAction,
) -> Result<(), String> {
    let label = embedded_label(tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    let result = match action {
        EmbeddedPublishBrowserAction::Back => webview.eval("window.history.back()"),
        EmbeddedPublishBrowserAction::Forward => webview.eval("window.history.forward()"),
        EmbeddedPublishBrowserAction::Reload => webview.reload(),
        EmbeddedPublishBrowserAction::Print => webview.print(),
        EmbeddedPublishBrowserAction::ClearData => webview.clear_all_browsing_data(),
    };
    result.map_err(|e| e.to_string())
}

pub(crate) fn set_browser_zoom(app: &AppHandle, tab_id: &str, zoom: f64) -> Result<(), String> {
    if !zoom.is_finite() {
        return Err("Zoom level must be a finite number".to_owned());
    }
    let label = embedded_label(tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    let clamped = zoom.clamp(MIN_BROWSER_ZOOM, MAX_BROWSER_ZOOM);
    webview.set_zoom(clamped).map_err(|e| e.to_string())
}

pub(crate) fn find_in_browser(
    app: &AppHandle,
    tab_id: &str,
    query: &str,
    forward: bool,
) -> Result<(), String> {
    let label = embedded_label(tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    if query.is_empty() {
        return webview
            .eval("window.getSelection()?.removeAllRanges()")
            .map_err(|e| e.to_string());
    }
    let encoded = serde_json::to_string(query).map_err(|e| e.to_string())?;
    let backwards = !forward;
    let script = format!("window.find({encoded}, false, {backwards}, true, false, false, false)");
    webview.eval(&script).map_err(|e| e.to_string())
}
