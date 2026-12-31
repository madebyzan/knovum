use std::path::{Path, PathBuf};

use tauri::{
    webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, Manager, Url,
};
use tauri_plugin_opener::OpenerExt;

use super::platform::emit_update_with_nav_state;
use super::super::requests::{
    EmbeddedPublishBrowserDownload, EmbeddedPublishBrowserOpenTab, EmbeddedPublishBrowserUpdate,
    EmbeddedPublishBrowserUserAgent,
};
use crate::foundation::{
    app_error::AppError,
    child_webview::is_allowed_publish_dock_url,
    tauri_events::{EMBEDDED_PUBLISH_BROWSER_DOWNLOAD, EMBEDDED_PUBLISH_BROWSER_OPEN_TAB},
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

pub(super) fn http_url_string(url: &Url) -> Option<String> {
    matches!(url.scheme(), "http" | "https").then(|| url.to_string())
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

fn emit_download(app: &AppHandle, payload: EmbeddedPublishBrowserDownload) {
    let _ = app.emit(EMBEDDED_PUBLISH_BROWSER_DOWNLOAD, &payload);
}

fn is_external_handoff_scheme(scheme: &str) -> bool {
    matches!(scheme, "mailto" | "tel")
}

fn open_externally(app: &AppHandle, url: &Url) {
    if let Err(err) = app.opener().open_url(url.as_str(), None::<&str>) {
        log::warn!("embedded browser external scheme dispatch failed: {err}");
    }
}

fn unique_download_path(dir: &Path, suggested: &Path) -> PathBuf {
    let raw_name = suggested
        .file_name()
        .and_then(|n| n.to_str())
        .map(str::trim)
        .filter(|n| !n.is_empty())
        .unwrap_or("download");
    let candidate = dir.join(raw_name);
    if !candidate.exists() {
        return candidate;
    }
    let stem = Path::new(raw_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("download");
    let ext = Path::new(raw_name).extension().and_then(|e| e.to_str());
    for index in 1..=999 {
        let name = match ext {
            Some(ext) => format!("{stem} ({index}).{ext}"),
            None => format!("{stem} ({index})"),
        };
        let next = dir.join(name);
        if !next.exists() {
            return next;
        }
    }
    candidate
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
    let download_tab_id = tab_id.to_owned();

    let mut builder = builder
        .on_page_load(move |webview, payload| {
            emit_update_with_nav_state(
                &webview,
                EmbeddedPublishBrowserUpdate {
                    tab_id: load_tab_id.clone(),
                    url: http_url_string(payload.url()),
                    title: None,
                    loading: Some(matches!(payload.event(), PageLoadEvent::Started)),
                    can_go_back: None,
                    can_go_forward: None,
                },
            );
        })
        .on_document_title_changed(move |webview, title| {
            let url = webview.url().ok().and_then(|u| http_url_string(&u));
            emit_update_with_nav_state(
                &webview,
                EmbeddedPublishBrowserUpdate {
                    tab_id: title_tab_id.clone(),
                    url,
                    title: Some(title),
                    loading: None,
                    can_go_back: None,
                    can_go_forward: None,
                },
            );
        })
        .on_navigation(move |url| {
            if !is_allowed_publish_dock_url(url) {
                return false;
            }
            if is_external_handoff_scheme(url.scheme()) {
                open_externally(&nav_app, url);
                return false;
            }
            true
        })
        .on_new_window(move |url, features| {
            if !is_allowed_publish_dock_url(&url) {
                return NewWindowResponse::Deny;
            }
            if is_external_handoff_scheme(url.scheme()) {
                open_externally(&popup_app, &url);
                return NewWindowResponse::Deny;
            }
            let is_http = matches!(url.scheme(), "http" | "https");
            if features.size().is_some() && (is_http || url.as_str() == "about:blank") {
                return NewWindowResponse::Allow;
            }
            if is_http {
                emit_open_tab(&popup_app, &popup_tab_id, url.to_string());
            }
            NewWindowResponse::Deny
        })
        .on_download(move |webview, event| {
            let app_handle = webview.app_handle();
            match event {
                DownloadEvent::Requested { destination, .. } => {
                    if let Ok(downloads_dir) = app_handle.path().download_dir() {
                        *destination = unique_download_path(&downloads_dir, destination);
                    }
                    true
                }
                DownloadEvent::Finished { path, success, .. } => {
                    let file_name = path
                        .as_ref()
                        .and_then(|p| p.file_name())
                        .and_then(|n| n.to_str())
                        .unwrap_or("download")
                        .to_owned();
                    let path_str = path.map(|p| p.to_string_lossy().into_owned());
                    emit_download(
                        app_handle,
                        EmbeddedPublishBrowserDownload {
                            tab_id: download_tab_id.clone(),
                            file_name,
                            path: path_str,
                            success,
                        },
                    );
                    true
                }
                _ => true,
            }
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
