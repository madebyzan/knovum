use std::sync::{Mutex, OnceLock};

use tauri::{
    webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, Manager, Url,
};

use super::requests::{
    EmbeddedPublishBounds, EmbeddedPublishBrowserAction, EmbeddedPublishBrowserUpdate,
};
use crate::foundation::{
    app_error::{AppError, AppErrorCode},
    child_webview::{
        is_allowed_publish_dock_url, op_failed, parse_http_url, resolve_bounds, show_at_bounds,
        show_or_create_child_webview, ChildInitialVisibility, ChildNavigationPolicy,
        ChildWebviewRequest, HttpUrlSchemePolicy,
    },
    reader_webview::PUBLISH_DOCK_WEBVIEW_PREFIX,
    tauri_events::EMBEDDED_PUBLISH_BROWSER_UPDATED,
};

const MIN_BROWSER_ZOOM: f64 = 0.25;
const MAX_BROWSER_ZOOM: f64 = 2.0;
const PAUSE_MEDIA_SCRIPT: &str =
    "document.querySelectorAll('video,audio').forEach((m)=>{try{m.pause()}catch{}})";

// WKWebView omits `Version/.. Safari/..` from its default UA, which causes sites like Baidu to
// treat it as a bot and redirect to blank CAPTCHA stubs. Match the real macOS Safari token.
#[cfg(target_os = "macos")]
const DESKTOP_SAFARI_USER_AGENT: &str =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";

static ACTIVE_VISIBLE_LABEL: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn active_visible_slot() -> &'static Mutex<Option<String>> {
    ACTIVE_VISIBLE_LABEL.get_or_init(|| Mutex::new(None))
}

fn embedded_label(tab_id: &str) -> String {
    let clean: String = tab_id
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .take(36)
        .collect();
    format!(
        "{PUBLISH_DOCK_WEBVIEW_PREFIX}{}",
        if clean.is_empty() { "tab" } else { &clean }
    )
}

fn http_url_string(url: &Url) -> Option<String> {
    matches!(url.scheme(), "http" | "https").then(|| url.to_string())
}

fn emit_browser_update(app: &AppHandle, update: EmbeddedPublishBrowserUpdate) {
    let _ = app.emit(EMBEDDED_PUBLISH_BROWSER_UPDATED, &update);
}

fn hide_sibling_webviews(app: &AppHandle, keep_label: Option<&str>) {
    {
        let mut slot = active_visible_slot()
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        if keep_label.is_some() && slot.as_deref() == keep_label {
            return;
        }
        *slot = keep_label.map(str::to_owned);
    }
    for (label, webview) in app.webviews() {
        if label.starts_with(PUBLISH_DOCK_WEBVIEW_PREFIX) && keep_label != Some(label.as_str()) {
            let _ = webview.eval(PAUSE_MEDIA_SCRIPT);
            let _ = webview.hide();
        }
    }
}

fn clear_active_visible_if_matches(label: &str) {
    let mut slot = active_visible_slot()
        .lock()
        .unwrap_or_else(|err| err.into_inner());
    if slot.as_deref() == Some(label) {
        *slot = None;
    }
}

#[cfg(target_os = "macos")]
fn dock_store_identifier() -> [u8; 16] {
    *b"knovum-pub-dock1"
}

fn configure_browser_builder(
    app: &AppHandle,
    label: &str,
    tab_id: &str,
    builder: WebviewBuilder<tauri::Wry>,
) -> Result<WebviewBuilder<tauri::Wry>, AppError> {
    let load_tab_id = tab_id.to_owned();
    let title_tab_id = tab_id.to_owned();
    let popup_app = app.clone();
    let popup_label = label.to_owned();

    let mut builder = builder
        .on_page_load(move |webview, payload| {
            emit_browser_update(
                webview.app_handle(),
                EmbeddedPublishBrowserUpdate {
                    tab_id: load_tab_id.clone(),
                    url: http_url_string(payload.url()),
                    title: None,
                    loading: Some(matches!(payload.event(), PageLoadEvent::Started)),
                },
            );
        })
        .on_document_title_changed(move |webview, title| {
            let url = webview.url().ok().and_then(|u| http_url_string(&u));
            emit_browser_update(
                webview.app_handle(),
                EmbeddedPublishBrowserUpdate {
                    tab_id: title_tab_id.clone(),
                    url,
                    title: Some(title),
                    loading: None,
                },
            );
        })
        .on_new_window(move |url, features| {
            if !is_allowed_publish_dock_url(&url) {
                return NewWindowResponse::Deny;
            }
            let is_http = matches!(url.scheme(), "http" | "https");
            // Explicit-size OAuth popups (including `about:blank` popups with window features)
            // need a popup window so `window.opener` works, while blocking unfeatured `about:blank`
            // popups that bypass navigation controls.
            if features.size().is_some() && (is_http || url.as_str() == "about:blank") {
                return NewWindowResponse::Allow;
            }
            // Normal target="_blank" links hop off the main thread before navigating so WKUIDelegate
            // / WebView2 NewWindowRequested returns Deny before navigate() runs on the next turn.
            if is_http {
                let app = popup_app.clone();
                let label = popup_label.clone();
                tauri::async_runtime::spawn(async move {
                    if let Some(webview) = app.get_webview(&label) {
                        if let Err(err) = webview.navigate(url) {
                            log::warn!("embedded browser popup navigation failed: {err}");
                        }
                    }
                });
            }
            NewWindowResponse::Deny
        });

    #[cfg(target_os = "macos")]
    {
        builder = builder
            .user_agent(DESKTOP_SAFARI_USER_AGENT)
            .allow_link_preview(true)
            .data_store_identifier(dock_store_identifier());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let profile_dir = app
            .path()
            .app_data_dir()
            .map_err(op_failed)?
            .join("publish-profiles")
            .join("dock");
        std::fs::create_dir_all(&profile_dir).map_err(op_failed)?;
        builder = builder.data_directory(profile_dir);
    }

    Ok(builder)
}

pub(crate) fn show_child_webview(
    app: &AppHandle,
    tab_id: &str,
    raw_url: &str,
    bounds: &EmbeddedPublishBounds,
) -> Result<(), AppError> {
    let target = parse_http_url(raw_url, HttpUrlSchemePolicy::DefaultHttps)?;
    let resolved = resolve_bounds(bounds.x, bounds.y, bounds.width, bounds.height)?;
    let label = embedded_label(tab_id);
    hide_sibling_webviews(app, Some(&label));
    let result = show_or_create_child_webview(
        app,
        ChildWebviewRequest {
            label: &label,
            target,
            bounds: resolved,
            navigation: ChildNavigationPolicy::Always,
            initial_visibility: ChildInitialVisibility::HiddenOnCreate,
        },
        |builder| configure_browser_builder(app, &label, tab_id, builder),
    );
    if result.is_err() {
        clear_active_visible_if_matches(&label);
    }
    result
}

pub(crate) fn sync_embedded_bounds(
    app: &AppHandle,
    tab_id: &str,
    bounds: &EmbeddedPublishBounds,
    visible: bool,
) -> Result<(), AppError> {
    if !visible {
        hide_sibling_webviews(app, None);
        return Ok(());
    }
    let label = embedded_label(tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    hide_sibling_webviews(app, Some(&label));
    let resolved = resolve_bounds(bounds.x, bounds.y, bounds.width, bounds.height)?;
    show_at_bounds(&webview, resolved)
}

pub(crate) fn close_child_webview(app: &AppHandle, tab_id: &str) -> Result<(), AppError> {
    let label = embedded_label(tab_id);
    clear_active_visible_if_matches(&label);
    if let Some(webview) = app.get_webview(&label) {
        webview.close().map_err(op_failed)?;
    }
    Ok(())
}

pub(crate) fn run_browser_action(
    app: &AppHandle,
    tab_id: &str,
    action: EmbeddedPublishBrowserAction,
) -> Result<(), AppError> {
    let Some(webview) = app.get_webview(&embedded_label(tab_id)) else {
        return Ok(());
    };
    match action {
        EmbeddedPublishBrowserAction::Back => webview.eval("window.history.back()"),
        EmbeddedPublishBrowserAction::Forward => webview.eval("window.history.forward()"),
        EmbeddedPublishBrowserAction::Reload => webview.reload(),
        EmbeddedPublishBrowserAction::Print => webview.print(),
        EmbeddedPublishBrowserAction::ClearData => webview.clear_all_browsing_data(),
    }
    .map_err(op_failed)
}

pub(crate) fn set_browser_zoom(app: &AppHandle, tab_id: &str, zoom: f64) -> Result<(), AppError> {
    if !zoom.is_finite() {
        return Err(AppError::new(
            AppErrorCode::InvalidArgument,
            "Zoom level must be a finite number",
        ));
    }
    let Some(webview) = app.get_webview(&embedded_label(tab_id)) else {
        return Ok(());
    };
    webview
        .set_zoom(zoom.clamp(MIN_BROWSER_ZOOM, MAX_BROWSER_ZOOM))
        .map_err(op_failed)
}

pub(crate) fn find_in_browser(
    app: &AppHandle,
    tab_id: &str,
    query: &str,
    forward: bool,
) -> Result<(), AppError> {
    let Some(webview) = app.get_webview(&embedded_label(tab_id)) else {
        return Ok(());
    };
    if query.is_empty() {
        return webview
            .eval("window.getSelection()?.removeAllRanges()")
            .map_err(op_failed);
    }
    let encoded = serde_json::to_string(query).map_err(op_failed)?;
    let backwards = !forward;
    let script = format!("window.find({encoded}, false, {backwards}, true, false, false, false)");
    webview.eval(&script).map_err(op_failed)
}
