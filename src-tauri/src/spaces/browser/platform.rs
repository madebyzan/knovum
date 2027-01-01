use tauri::{Emitter, Manager, Webview};

use super::contracts::SpaceBrowserUpdate;
use crate::foundation::tauri_events::SPACE_BROWSER_UPDATED;

const PAUSE_MEDIA_SCRIPT: &str =
    "document.querySelectorAll('video,audio').forEach((m)=>{try{m.pause()}catch{}})";

#[cfg(target_os = "macos")]
const SNAPSHOT_TIMEOUT_MS: u64 = 250;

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

pub(super) fn emit_update_with_nav_state(webview: &Webview, update: SpaceBrowserUpdate) {
    let app = webview.app_handle().clone();
    #[cfg(target_os = "macos")]
    {
        let fallback_app = app.clone();
        let fallback_update = update.clone();
        let mut update = update;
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
                let _ = app.emit(SPACE_BROWSER_UPDATED, &update);
            })
            .is_err()
        {
            let _ = fallback_app.emit(SPACE_BROWSER_UPDATED, &fallback_update);
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app.emit(SPACE_BROWSER_UPDATED, &update);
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

#[cfg(target_os = "macos")]
fn encode_ns_image_jpeg(image: *mut objc2::runtime::AnyObject) -> Option<String> {
    use base64::Engine as _;
    use objc2::{class, msg_send, rc::autoreleasepool, runtime::AnyObject};

    if image.is_null() {
        return None;
    }
    autoreleasepool(|_| unsafe {
        let tiff: *mut AnyObject = msg_send![image, TIFFRepresentation];
        if tiff.is_null() {
            return None;
        }
        let rep: *mut AnyObject = msg_send![class!(NSBitmapImageRep), imageRepWithData: tiff];
        if rep.is_null() {
            return None;
        }
        let props: *mut AnyObject = msg_send![class!(NSDictionary), dictionary];
        // NSBitmapImageFileTypeJPEG = 3
        let jpeg: *mut AnyObject =
            msg_send![rep, representationUsingType: 3usize, properties: props];
        if jpeg.is_null() {
            return None;
        }
        let ptr: *const u8 = msg_send![jpeg, bytes];
        let len: usize = msg_send![jpeg, length];
        if ptr.is_null() || len == 0 {
            return None;
        }
        let bytes = std::slice::from_raw_parts(ptr, len);
        let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
        Some(format!("data:image/jpeg;base64,{encoded}"))
    })
}

#[cfg(target_os = "macos")]
pub(super) async fn capture_snapshot_data_url(webview: &Webview) -> Option<String> {
    use std::sync::Mutex;
    use std::time::Duration;

    use block2::RcBlock;
    use objc2::{
        msg_send,
        runtime::{AnyObject, Bool},
        sel,
    };

    let (tx, rx) = tokio::sync::oneshot::channel::<Option<String>>();
    let dispatched = webview.with_webview(move |platform| {
        let wk_webview = platform.inner().cast::<AnyObject>();
        if wk_webview.is_null() {
            let _ = tx.send(None);
            return;
        }
        unsafe {
            let supported: Bool = msg_send![
                wk_webview,
                respondsToSelector: sel!(takeSnapshotWithConfiguration:completionHandler:)
            ];
            if !supported.as_bool() {
                let _ = tx.send(None);
                return;
            }
            let sender = Mutex::new(Some(tx));
            let block = RcBlock::new(move |image: *mut AnyObject, _error: *mut AnyObject| {
                let result = encode_ns_image_jpeg(image);
                if let Ok(mut guard) = sender.lock() {
                    if let Some(tx) = guard.take() {
                        let _ = tx.send(result);
                    }
                }
            });
            let null_config: *const AnyObject = std::ptr::null();
            let _: () = msg_send![
                wk_webview,
                takeSnapshotWithConfiguration: null_config,
                completionHandler: &*block
            ];
        }
    });
    if dispatched.is_err() {
        return None;
    }
    tokio::time::timeout(Duration::from_millis(SNAPSHOT_TIMEOUT_MS), rx)
        .await
        .ok()
        .and_then(|res| res.ok())
        .flatten()
}

#[cfg(not(target_os = "macos"))]
pub(super) async fn capture_snapshot_data_url(_webview: &Webview) -> Option<String> {
    None
}
