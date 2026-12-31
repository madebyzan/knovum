use tauri::{
    webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, Url, Webview,
};
#[cfg(not(target_os = "macos"))]
use tauri::Manager;
use tauri_plugin_opener::OpenerExt;

use super::super::requests::{
    EmbeddedPublishBrowserOpenTab, EmbeddedPublishBrowserUpdate, EmbeddedPublishBrowserUserAgent,
};
use crate::foundation::{
    app_error::AppError,
    child_webview::is_allowed_publish_dock_url,
    tauri_events::{EMBEDDED_PUBLISH_BROWSER_OPEN_TAB, EMBEDDED_PUBLISH_BROWSER_UPDATED},
};
#[cfg(not(target_os = "macos"))]
use crate::foundation::child_webview::op_failed;

// WKWebView omits `Version/.. Safari/..` from its default UA, which causes sites like Baidu to
// treat it as a bot and redirect to blank CAPTCHA stubs. Match the real macOS Safari token.
#[cfg(target_os = "macos")]
const DESKTOP_USER_AGENT: &str =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";

const MOBILE_USER_AGENT: &str =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";

#[cfg(target_os = "macos")]
fn dock_store_identifier() -> [u8; 16] {
    *b"knovum-pub-dock1"
}

fn http_url_string(url: &Url) -> Option<String> {
    matches!(url.scheme(), "http" | "https").then(|| url.to_string())
}

fn emit_browser_update(app: &AppHandle, update: EmbeddedPublishBrowserUpdate) {
    let _ = app.emit(EMBEDDED_PUBLISH_BROWSER_UPDATED, &update);
}

fn emit_open_tab(app: &AppHandle, source_tab_id: &str, url: String) {
    let _ = app.emit(
        EMBEDDED_PUBLISH_BROWSER_OPEN_TAB,
        &EmbeddedPublishBrowserOpenTab {
            source_tab_id: source_tab_id.to_owned(),
            url,
        },
    );
}

fn open_mailto_externally(app: &AppHandle, url: &Url) {
    if let Err(err) = app.opener().open_url(url.as_str(), None::<&str>) {
        log::warn!("embedded browser mailto dispatch failed: {err}");
    }
}

pub(super) fn configure_browser_builder(
    app: &AppHandle,
    tab_id: &str,
    user_agent: EmbeddedPublishBrowserUserAgent,
    builder: WebviewBuilder<tauri::Wry>,
) -> Result<WebviewBuilder<tauri::Wry>, AppError> {
    let load_tab_id = tab_id.to_owned();
    let title_tab_id = tab_id.to_owned();
    let nav_app = app.clone();
    let popup_app = app.clone();
    let popup_tab_id = tab_id.to_owned();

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
        .on_navigation(move |url| {
            if !is_allowed_publish_dock_url(url) {
                return false;
            }
            if url.scheme() == "mailto" {
                open_mailto_externally(&nav_app, url);
                return false;
            }
            true
        })
        .on_new_window(move |url, features| {
            if !is_allowed_publish_dock_url(&url) {
                return NewWindowResponse::Deny;
            }
            if url.scheme() == "mailto" {
                open_mailto_externally(&popup_app, &url);
                return NewWindowResponse::Deny;
            }
            let is_http = matches!(url.scheme(), "http" | "https");
            // Explicit-size OAuth popups (including `about:blank` popups with window features)
            // need a popup window so `window.opener` works, while blocking unfeatured `about:blank`
            // popups that bypass navigation controls.
            if features.size().is_some() && (is_http || url.as_str() == "about:blank") {
                return NewWindowResponse::Allow;
            }
            // Normal `target="_blank"` links open as a new right-sidebar tab instead of hijacking
            // the current page.
            if is_http {
                emit_open_tab(&popup_app, &popup_tab_id, url.to_string());
            }
            NewWindowResponse::Deny
        });

    builder = apply_platform_profile(app, user_agent, builder)?;
    Ok(builder)
}

fn apply_platform_profile(
    app: &AppHandle,
    user_agent: EmbeddedPublishBrowserUserAgent,
    mut builder: WebviewBuilder<tauri::Wry>,
) -> Result<WebviewBuilder<tauri::Wry>, AppError> {
    #[cfg(target_os = "macos")]
    {
        let ua = match user_agent {
            EmbeddedPublishBrowserUserAgent::Desktop => DESKTOP_USER_AGENT,
            EmbeddedPublishBrowserUserAgent::Mobile => MOBILE_USER_AGENT,
        };
        builder = builder
            .user_agent(ua)
            .allow_link_preview(true)
            .data_store_identifier(dock_store_identifier());
        let _ = app;
    }
    #[cfg(not(target_os = "macos"))]
    {
        if matches!(user_agent, EmbeddedPublishBrowserUserAgent::Mobile) {
            builder = builder.user_agent(MOBILE_USER_AGENT);
        }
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

#[cfg(target_os = "macos")]
pub(super) fn configure_platform_webview(webview: &Webview) {
    let _ = webview.with_webview(|platform| {
        use objc2::{
            msg_send,
            runtime::{AnyObject, Bool},
        };
        let wk_webview = platform.inner().cast::<AnyObject>();
        if !wk_webview.is_null() {
            unsafe {
                let _: () =
                    msg_send![wk_webview, setAllowsBackForwardNavigationGestures: Bool::YES];
            }
        }
    });
}

#[cfg(not(target_os = "macos"))]
pub(super) fn configure_platform_webview(_webview: &Webview) {}
