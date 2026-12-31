mod builder;
pub(crate) mod commands;
pub(crate) mod contracts;
mod platform;
#[cfg(test)]
mod tests;

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use tauri::{AppHandle, Manager};

use self::contracts::{
    OpenSpaceBrowserRequest, SpaceBrowserAction, SpaceBrowserBounds, SpaceBrowserUpdate,
    SpaceBrowserUserAgent,
};
use crate::foundation::{
    app_error::{AppError, AppErrorCode},
    child_webview::{
        op_failed, parse_http_url, resolve_bounds, set_atomic_bounds, show_at_bounds,
        show_or_create_child_webview, ChildInitialVisibility, ChildNavigationPolicy,
        ChildWebviewRequest, HttpUrlSchemePolicy,
    },
    reader_webview::SPACE_BROWSER_WEBVIEW_PREFIX,
};

const MIN_BROWSER_ZOOM: f64 = 0.25;
const MAX_BROWSER_ZOOM: f64 = 2.0;

struct TabRuntimeState {
    label: String,
    generation: u32,
    user_agent: SpaceBrowserUserAgent,
    last_find_query: Option<String>,
}

static ACTIVE_VISIBLE_LABEL: OnceLock<Mutex<Option<String>>> = OnceLock::new();
static TAB_STATES: OnceLock<Mutex<HashMap<String, TabRuntimeState>>> = OnceLock::new();

fn active_visible_slot() -> &'static Mutex<Option<String>> {
    ACTIVE_VISIBLE_LABEL.get_or_init(|| Mutex::new(None))
}

fn tab_states() -> &'static Mutex<HashMap<String, TabRuntimeState>> {
    TAB_STATES.get_or_init(|| Mutex::new(HashMap::new()))
}

fn format_webview_label(tab_id: &str, generation: u32) -> String {
    let clean: String = tab_id
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .take(32)
        .collect();
    let stem = if clean.is_empty() { "tab" } else { &clean };
    if generation == 0 {
        format!("{SPACE_BROWSER_WEBVIEW_PREFIX}{stem}")
    } else {
        format!("{SPACE_BROWSER_WEBVIEW_PREFIX}{stem}-g{generation}")
    }
}

fn current_label(tab_id: &str) -> String {
    let states = tab_states().lock().unwrap_or_else(|e| e.into_inner());
    states
        .get(tab_id)
        .map(|s| s.label.clone())
        .unwrap_or_else(|| format_webview_label(tab_id, 0))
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
        if label.starts_with(SPACE_BROWSER_WEBVIEW_PREFIX) && keep_label != Some(label.as_str()) {
            platform::set_media_suspended(&webview, true);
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

fn resolve_label_for_open(
    app: &AppHandle,
    tab_id: &str,
    user_agent: SpaceBrowserUserAgent,
) -> Result<String, AppError> {
    let mut old_label: Option<String> = None;
    let next_label = {
        let mut states = tab_states().lock().unwrap_or_else(|e| e.into_inner());
        match states.get_mut(tab_id) {
            Some(state) if state.user_agent != user_agent => {
                old_label = Some(state.label.clone());
                state.generation = state.generation.wrapping_add(1);
                state.user_agent = user_agent;
                state.last_find_query = None;
                state.label = format_webview_label(tab_id, state.generation);
                state.label.clone()
            }
            Some(state) => state.label.clone(),
            None => {
                let label = format_webview_label(tab_id, 0);
                states.insert(
                    tab_id.to_owned(),
                    TabRuntimeState {
                        label: label.clone(),
                        generation: 0,
                        user_agent,
                        last_find_query: None,
                    },
                );
                label
            }
        }
    };
    if let Some(prev) = old_label {
        clear_active_visible_if_matches(&prev);
        if let Some(existing) = app.get_webview(&prev) {
            existing.close().map_err(op_failed)?;
        }
    }
    Ok(next_label)
}

pub(crate) fn show_child_webview(
    app: &AppHandle,
    request: &OpenSpaceBrowserRequest,
) -> Result<(), AppError> {
    let target = parse_http_url(&request.url, HttpUrlSchemePolicy::DefaultHttps)?;
    let resolved = resolve_bounds(
        request.bounds.x,
        request.bounds.y,
        request.bounds.width,
        request.bounds.height,
    )?;
    let label = resolve_label_for_open(app, &request.tab_id, request.user_agent)?;
    let existed = app.get_webview(&label).is_some();
    let was_active_visible = active_visible_slot()
        .lock()
        .unwrap_or_else(|err| err.into_inner())
        .as_deref()
        == Some(label.as_str());
    // Newly created or previously hidden webviews stay hidden until sync_browser_bounds reveals them.
    hide_sibling_webviews(
        app,
        (existed && was_active_visible).then_some(label.as_str()),
    );
    let result = show_or_create_child_webview(
        app,
        ChildWebviewRequest {
            label: &label,
            target,
            bounds: resolved,
            navigation: ChildNavigationPolicy::Always,
            initial_visibility: ChildInitialVisibility::HiddenOnCreate,
        },
        |wv_builder| {
            builder::configure_browser_builder(app, &request.tab_id, request.user_agent, wv_builder)
        },
    );
    if result.is_err() {
        clear_active_visible_if_matches(&label);
        return result;
    }
    if !existed {
        if let Some(webview) = app.get_webview(&label) {
            platform::configure_platform_webview(&webview);
        }
    }
    Ok(())
}

pub(crate) fn sync_browser_bounds(
    app: &AppHandle,
    tab_id: &str,
    bounds: &SpaceBrowserBounds,
    visible: bool,
) -> Result<(), AppError> {
    if !visible {
        hide_sibling_webviews(app, None);
        return Ok(());
    }
    let label = current_label(tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    let resolved = resolve_bounds(bounds.x, bounds.y, bounds.width, bounds.height)?;
    let already_visible = active_visible_slot()
        .lock()
        .unwrap_or_else(|err| err.into_inner())
        .as_deref()
        == Some(label.as_str());
    if already_visible {
        return set_atomic_bounds(&webview, resolved);
    }
    hide_sibling_webviews(app, Some(&label));
    platform::set_media_suspended(&webview, false);
    show_at_bounds(&webview, resolved)
}

pub(crate) async fn capture_browser_snapshot(app: &AppHandle, tab_id: &str) -> Option<String> {
    let webview = app.get_webview(&current_label(tab_id))?;
    platform::capture_snapshot_data_url(&webview).await
}

pub(crate) fn close_child_webview(app: &AppHandle, tab_id: &str) -> Result<(), AppError> {
    let label = tab_states()
        .lock()
        .unwrap_or_else(|err| err.into_inner())
        .remove(tab_id)
        .map(|s| s.label)
        .unwrap_or_else(|| format_webview_label(tab_id, 0));
    clear_active_visible_if_matches(&label);
    if let Some(webview) = app.get_webview(&label) {
        webview.close().map_err(op_failed)?;
    }
    Ok(())
}

pub(crate) fn run_browser_action(
    app: &AppHandle,
    tab_id: &str,
    action: SpaceBrowserAction,
) -> Result<(), AppError> {
    let Some(webview) = app.get_webview(&current_label(tab_id)) else {
        return Ok(());
    };
    let result = match action {
        SpaceBrowserAction::Back => webview.eval("window.history.back()"),
        SpaceBrowserAction::Forward => webview.eval("window.history.forward()"),
        SpaceBrowserAction::Reload => webview.reload(),
        SpaceBrowserAction::Stop => webview.eval("window.stop()"),
        SpaceBrowserAction::Print => webview.print(),
        SpaceBrowserAction::ClearData => webview.clear_all_browsing_data(),
    }
    .map_err(op_failed);
    if result.is_ok()
        && matches!(
            action,
            SpaceBrowserAction::Back | SpaceBrowserAction::Forward
        )
    {
        let url = webview
            .url()
            .ok()
            .and_then(|u| builder::http_url_string(&u));
        platform::emit_update_with_nav_state(
            &webview,
            SpaceBrowserUpdate {
                tab_id: tab_id.to_owned(),
                url,
                title: None,
                loading: None,
                can_go_back: None,
                can_go_forward: None,
            },
        );
    }
    result
}

pub(crate) fn set_browser_zoom(app: &AppHandle, tab_id: &str, zoom: f64) -> Result<(), AppError> {
    if !zoom.is_finite() {
        return Err(AppError::new(
            AppErrorCode::InvalidArgument,
            "Zoom level must be a finite number",
        ));
    }
    let Some(webview) = app.get_webview(&current_label(tab_id)) else {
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
    let Some(webview) = app.get_webview(&current_label(tab_id)) else {
        return Ok(());
    };
    if query.is_empty() {
        let prev = tab_states()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get_mut(tab_id)
            .and_then(|s| s.last_find_query.take());
        let Some(last) = prev else {
            return Ok(());
        };
        let encoded = serde_json::to_string(&last).map_err(op_failed)?;
        let script = format!(
            "(()=>{{const s=window.getSelection?.();if(s&&s.toString().trim().toLowerCase()==={encoded}.trim().toLowerCase())s.removeAllRanges()}})()"
        );
        return webview.eval(&script).map_err(op_failed);
    }
    if let Some(state) = tab_states()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get_mut(tab_id)
    {
        state.last_find_query = Some(query.to_owned());
    }
    let encoded = serde_json::to_string(query).map_err(op_failed)?;
    let backwards = !forward;
    let script = format!("window.find({encoded}, false, {backwards}, true, false, false, false)");
    webview.eval(&script).map_err(op_failed)
}
