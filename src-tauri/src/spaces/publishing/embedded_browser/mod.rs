mod builder;

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use tauri::{AppHandle, Manager};

use super::requests::{
    EmbeddedPublishBounds, EmbeddedPublishBrowserAction, EmbeddedPublishBrowserUserAgent,
};
use crate::foundation::{
    app_error::{AppError, AppErrorCode},
    child_webview::{
        op_failed, parse_http_url, resolve_bounds, show_at_bounds, show_or_create_child_webview,
        ChildInitialVisibility, ChildNavigationPolicy, ChildWebviewRequest, HttpUrlSchemePolicy,
    },
    reader_webview::PUBLISH_DOCK_WEBVIEW_PREFIX,
};

const MIN_BROWSER_ZOOM: f64 = 0.25;
const MAX_BROWSER_ZOOM: f64 = 2.0;
const PAUSE_MEDIA_SCRIPT: &str =
    "document.querySelectorAll('video,audio').forEach((m)=>{try{m.pause()}catch{}})";

static ACTIVE_VISIBLE_LABEL: OnceLock<Mutex<Option<String>>> = OnceLock::new();
static TAB_USER_AGENTS: OnceLock<Mutex<HashMap<String, EmbeddedPublishBrowserUserAgent>>> =
    OnceLock::new();

fn active_visible_slot() -> &'static Mutex<Option<String>> {
    ACTIVE_VISIBLE_LABEL.get_or_init(|| Mutex::new(None))
}

fn tab_user_agents() -> &'static Mutex<HashMap<String, EmbeddedPublishBrowserUserAgent>> {
    TAB_USER_AGENTS.get_or_init(|| Mutex::new(HashMap::new()))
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

fn recreate_if_user_agent_changed(
    app: &AppHandle,
    label: &str,
    user_agent: EmbeddedPublishBrowserUserAgent,
) -> Result<(), AppError> {
    let mut map = tab_user_agents()
        .lock()
        .unwrap_or_else(|err| err.into_inner());
    let changed = map.get(label).is_some_and(|prev| *prev != user_agent);
    map.insert(label.to_owned(), user_agent);
    drop(map);
    if changed {
        clear_active_visible_if_matches(label);
        if let Some(existing) = app.get_webview(label) {
            existing.close().map_err(op_failed)?;
        }
    }
    Ok(())
}

pub(crate) fn show_child_webview(
    app: &AppHandle,
    tab_id: &str,
    raw_url: &str,
    bounds: &EmbeddedPublishBounds,
    user_agent: EmbeddedPublishBrowserUserAgent,
) -> Result<(), AppError> {
    let target = parse_http_url(raw_url, HttpUrlSchemePolicy::DefaultHttps)?;
    let resolved = resolve_bounds(bounds.x, bounds.y, bounds.width, bounds.height)?;
    let label = embedded_label(tab_id);
    recreate_if_user_agent_changed(app, &label, user_agent)?;
    let existed = app.get_webview(&label).is_some();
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
        |wv_builder| builder::configure_browser_builder(app, tab_id, user_agent, wv_builder),
    );
    if result.is_err() {
        clear_active_visible_if_matches(&label);
        return result;
    }
    if !existed {
        if let Some(webview) = app.get_webview(&label) {
            builder::configure_platform_webview(&webview);
        }
    }
    Ok(())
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
    tab_user_agents()
        .lock()
        .unwrap_or_else(|err| err.into_inner())
        .remove(&label);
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
        EmbeddedPublishBrowserAction::Stop => webview.eval("window.stop()"),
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
