use tauri::{Emitter, Webview};

use super::super::requests::EmbeddedPublishBrowserUpdate;
use crate::foundation::tauri_events::EMBEDDED_PUBLISH_BROWSER_UPDATED;

const PAUSE_MEDIA_SCRIPT: &str =
    "document.querySelectorAll('video,audio').forEach((m)=>{try{m.pause()}catch{}})";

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

pub(super) fn emit_update_with_nav_state(
    webview: &Webview,
    mut update: EmbeddedPublishBrowserUpdate,
) {
    let app = webview.app_handle().clone();
    #[cfg(target_os = "macos")]
    {
        let fallback_app = app.clone();
        let fallback_update = update.clone();
        if webview
            .with_webview(move |platform| {
                use objc2::{
                    msg_send,
                    runtime::{AnyObject, Bool},
                };
                let wk_webview = platform.inner().cast::<AnyObject>();
                if !wk_webview.is_null() {
                    unsafe {
                        let back: Bool = msg_send![wk_webview, canGoBack];
                        let forward: Bool = msg_send![wk_webview, canGoForward];
                        update.can_go_back = Some(back.as_bool());
                        update.can_go_forward = Some(forward.as_bool());
                    }
                }
                let _ = app.emit(EMBEDDED_PUBLISH_BROWSER_UPDATED, &update);
            })
            .is_err()
        {
            let _ = fallback_app.emit(EMBEDDED_PUBLISH_BROWSER_UPDATED, &fallback_update);
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app.emit(EMBEDDED_PUBLISH_BROWSER_UPDATED, &update);
    }
}

pub(super) fn set_media_suspended(webview: &Webview, suspended: bool) {
    if suspended {
        let _ = webview.eval(PAUSE_MEDIA_SCRIPT);
    }
    #[cfg(target_os = "macos")]
    {
        let _ = webview.with_webview(move |platform| {
            use objc2::{
                msg_send,
                runtime::{AnyObject, Bool},
                sel,
            };
            let wk_webview = platform.inner().cast::<AnyObject>();
            if wk_webview.is_null() {
                return;
            }
            unsafe {
                let can_suspend: Bool = msg_send![
                    wk_webview,
                    respondsToSelector: sel!(setAllMediaPlaybackSuspended:completionHandler:)
                ];
                if can_suspend.as_bool() {
                    let null_handler: *const AnyObject = std::ptr::null();
                    let _: () = msg_send![
                        wk_webview,
                        setAllMediaPlaybackSuspended: Bool::new(suspended),
                        completionHandler: null_handler
                    ];
                }
            }
        });
    }
}
