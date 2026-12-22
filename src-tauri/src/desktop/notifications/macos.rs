use std::panic::AssertUnwindSafe;
use std::path::Path;
use std::ptr::NonNull;
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::Duration;

use block2::{DynBlock, RcBlock};
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::{AnyObject, Bool, ProtocolObject};
use objc2::{define_class, msg_send, AnyThread, DefinedClass};
use objc2_foundation::{NSBundle, NSDictionary, NSError, NSObject, NSObjectProtocol, NSString};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent, UNNotification,
    UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse,
    UNNotificationSettings, UNNotificationSound, UNUserNotificationCenter,
    UNUserNotificationCenterDelegate,
};
use tauri::AppHandle;

use super::activate_target;
use crate::foundation::desktop_notifications::{
    DesktopNotificationPermission, DesktopNotificationTarget,
};

pub(super) const SETTINGS_URL: &str =
    "x-apple.systempreferences:com.apple.Notifications-Settings.extension";

const QUERY_TIMEOUT: Duration = Duration::from_secs(3);
const PROMPT_TIMEOUT: Duration = Duration::from_secs(60);
const DELIVERY_TIMEOUT: Duration = Duration::from_secs(5);
const TARGET_USER_INFO_KEY: &str = "knovumNotificationTarget";
const BUNDLE_REQUIRED_ERROR: &str =
    "macOS system notifications require running from the packaged Knovum.app bundle";

struct DelegateIvars {
    on_activate: Box<dyn Fn(DesktopNotificationTarget) + Send + Sync>,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "KnovumNotificationCenterDelegate"]
    #[ivars = DelegateIvars]
    struct NotificationCenterDelegate;

    unsafe impl NSObjectProtocol for NotificationCenterDelegate {}

    #[allow(non_snake_case)]
    unsafe impl UNUserNotificationCenterDelegate for NotificationCenterDelegate {
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn userNotificationCenter_willPresentNotification_withCompletionHandler(
            &self,
            _center: &UNUserNotificationCenter,
            _notification: &UNNotification,
            completion_handler: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
        ) {
            completion_handler.call((UNNotificationPresentationOptions::Banner
                | UNNotificationPresentationOptions::List
                | UNNotificationPresentationOptions::Sound,));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn userNotificationCenter_didReceiveNotificationResponse_withCompletionHandler(
            &self,
            _center: &UNUserNotificationCenter,
            response: &UNNotificationResponse,
            completion_handler: &DynBlock<dyn Fn()>,
        ) {
            let target = extract_target(response);
            (self.ivars().on_activate)(target);
            completion_handler.call(());
        }
    }
);

struct RetainedDelegate(Retained<NotificationCenterDelegate>);
// Kept alive for process lifetime so UNUserNotificationCenter's weak delegate stays valid.
unsafe impl Send for RetainedDelegate {}
unsafe impl Sync for RetainedDelegate {}

static DELEGATE: OnceLock<RetainedDelegate> = OnceLock::new();

/// Returns true only when `exe_path` lives inside a genuine macOS `.app` bundle
/// (`<AppName>.app/Contents/MacOS/<binary>`). Unbundled binaries (such as `target/debug/knovum`)
/// may embed `__TEXT,__info_plist`, yet LaunchServices provides no bundle proxy for them.
pub(in crate::desktop) fn is_app_bundle_exe_path(exe_path: &Path) -> bool {
    let Some(macos_dir) = exe_path.parent() else {
        return false;
    };
    let Some(contents_dir) = macos_dir.parent() else {
        return false;
    };
    let Some(bundle_dir) = contents_dir.parent() else {
        return false;
    };
    macos_dir.file_name().and_then(|name| name.to_str()) == Some("MacOS")
        && contents_dir.file_name().and_then(|name| name.to_str()) == Some("Contents")
        && bundle_dir.extension().and_then(|ext| ext.to_str()) == Some("app")
}

fn running_in_app_bundle() -> bool {
    let Ok(exe_path) = std::env::current_exe() else {
        return false;
    };
    if !is_app_bundle_exe_path(&exe_path) {
        return false;
    }
    autoreleasepool(|_| NSBundle::mainBundle().bundleIdentifier().is_some())
}

fn current_center() -> Option<Retained<UNUserNotificationCenter>> {
    if !running_in_app_bundle() {
        return None;
    }
    autoreleasepool(|_| {
        objc2::exception::catch(AssertUnwindSafe(
            UNUserNotificationCenter::currentNotificationCenter,
        ))
        .ok()
    })
}

fn map_authorization(status: UNAuthorizationStatus) -> DesktopNotificationPermission {
    match status {
        UNAuthorizationStatus::Authorized
        | UNAuthorizationStatus::Provisional
        | UNAuthorizationStatus::Ephemeral => DesktopNotificationPermission::Granted,
        UNAuthorizationStatus::Denied => DesktopNotificationPermission::Denied,
        UNAuthorizationStatus::NotDetermined => DesktopNotificationPermission::NotDetermined,
        _ => DesktopNotificationPermission::Unsupported,
    }
}

fn extract_target(response: &UNNotificationResponse) -> DesktopNotificationTarget {
    autoreleasepool(|_| {
        let user_info = response.notification().request().content().userInfo();
        let key = NSString::from_str(TARGET_USER_INFO_KEY);
        let Some(value) = user_info.objectForKey(&key) else {
            return DesktopNotificationTarget::default();
        };
        let Ok(raw) = value.downcast::<NSString>() else {
            return DesktopNotificationTarget::default();
        };
        serde_json::from_str(&raw.to_string()).unwrap_or_default()
    })
}

pub(super) fn install_click_handler(app: &AppHandle) {
    let Some(center) = current_center() else {
        return;
    };
    let handle = app.clone();
    let delegate = DELEGATE.get_or_init(|| {
        let allocated = NotificationCenterDelegate::alloc().set_ivars(DelegateIvars {
            on_activate: Box::new(move |target| activate_target(&handle, target)),
        });
        let initialized: Retained<NotificationCenterDelegate> =
            unsafe { msg_send![super(allocated), init] };
        RetainedDelegate(initialized)
    });
    let protocol_ref = ProtocolObject::from_ref(&*delegate.0);
    center.setDelegate(Some(protocol_ref));
}

pub(super) fn permission_status() -> DesktopNotificationPermission {
    let Some(center) = current_center() else {
        return DesktopNotificationPermission::Unsupported;
    };
    let (tx, rx) = mpsc::channel::<DesktopNotificationPermission>();
    let sender = Mutex::new(Some(tx));
    let block = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
        let status = map_authorization(unsafe { settings.as_ref() }.authorizationStatus());
        if let Ok(mut guard) = sender.lock() {
            if let Some(tx) = guard.take() {
                let _ = tx.send(status);
            }
        }
    });
    center.getNotificationSettingsWithCompletionHandler(&block);
    rx.recv_timeout(QUERY_TIMEOUT)
        .unwrap_or(DesktopNotificationPermission::NotDetermined)
}

pub(super) fn request_permission() -> DesktopNotificationPermission {
    let current = permission_status();
    if matches!(
        current,
        DesktopNotificationPermission::Granted
            | DesktopNotificationPermission::Denied
            | DesktopNotificationPermission::Unsupported
    ) {
        return current;
    }
    let Some(center) = current_center() else {
        return DesktopNotificationPermission::Unsupported;
    };
    let (tx, rx) = mpsc::channel::<DesktopNotificationPermission>();
    let sender = Mutex::new(Some(tx));
    let block = RcBlock::new(move |granted: Bool, _error: *mut NSError| {
        let status = if granted.as_bool() {
            DesktopNotificationPermission::Granted
        } else {
            DesktopNotificationPermission::Denied
        };
        if let Ok(mut guard) = sender.lock() {
            if let Some(tx) = guard.take() {
                let _ = tx.send(status);
            }
        }
    });
    center.requestAuthorizationWithOptions_completionHandler(
        UNAuthorizationOptions::Alert
            | UNAuthorizationOptions::Sound
            | UNAuthorizationOptions::Badge,
        &block,
    );
    rx.recv_timeout(PROMPT_TIMEOUT)
        .unwrap_or_else(|_| permission_status())
}

pub(super) fn send(
    title: &str,
    body: &str,
    target: &DesktopNotificationTarget,
) -> Result<(), String> {
    let Some(center) = current_center() else {
        return Err(BUNDLE_REQUIRED_ERROR.to_owned());
    };
    let target_json = serde_json::to_string(target).map_err(|error| error.to_string())?;
    let (tx, rx) = mpsc::channel::<Result<(), String>>();
    let sender = Mutex::new(Some(tx));
    let completion = RcBlock::new(move |error: *mut NSError| {
        let outcome = match unsafe { error.as_ref() } {
            None => Ok(()),
            Some(err) => Err(err.localizedDescription().to_string()),
        };
        if let Ok(mut guard) = sender.lock() {
            if let Some(tx) = guard.take() {
                let _ = tx.send(outcome);
            }
        }
    });

    autoreleasepool(|_| {
        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(title));
        content.setBody(&NSString::from_str(body));
        content.setSound(Some(&UNNotificationSound::defaultSound()));

        let key = NSString::from_str(TARGET_USER_INFO_KEY);
        let value = NSString::from_str(&target_json);
        let typed_info: Retained<NSDictionary<NSString, AnyObject>> =
            NSDictionary::from_slices(&[&*key], &[value.as_ref()]);
        // SAFETY: NSDictionary<NSString, AnyObject> is layout-identical to erased NSDictionary
        // and NSString keys/values satisfy UNNotificationContent userInfo plist requirements.
        let user_info: Retained<NSDictionary> = unsafe { Retained::cast_unchecked(typed_info) };
        unsafe { content.setUserInfo(&user_info) };

        let identifier = NSString::from_str(&uuid::Uuid::new_v4().to_string());
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
            &identifier,
            &content,
            None,
        );
        center.addNotificationRequest_withCompletionHandler(&request, Some(&completion));
    });

    rx.recv_timeout(DELIVERY_TIMEOUT)
        .map_err(|_| "timed out waiting for macOS notification delivery".to_owned())?
}
