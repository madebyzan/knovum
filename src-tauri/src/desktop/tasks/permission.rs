use crate::foundation::desktop_tasks::NotificationPermissionStatus;

#[cfg(target_os = "macos")]
mod platform {
    use super::NotificationPermissionStatus;
    use block2::RcBlock;
    use objc2::runtime::{AnyClass, AnyObject, Bool};
    use objc2::{msg_send, sel};
    use std::sync::{mpsc, Mutex};
    use std::time::Duration;

    #[link(name = "UserNotifications", kind = "framework")]
    extern "C" {}

    const AUTHORIZATION_STATUS_NOT_DETERMINED: isize = 0;
    const AUTHORIZATION_STATUS_DENIED: isize = 1;
    const AUTHORIZATION_STATUS_AUTHORIZED: isize = 2;
    const AUTHORIZATION_STATUS_PROVISIONAL: isize = 3;
    const AUTHORIZATION_STATUS_EPHEMERAL: isize = 4;

    // UNAuthorizationOptionBadge (1) | UNAuthorizationOptionSound (2) | UNAuthorizationOptionAlert (4)
    const REQUEST_OPTIONS: usize = (1 << 0) | (1 << 1) | (1 << 2);
    const QUERY_TIMEOUT: Duration = Duration::from_secs(3);
    const PROMPT_TIMEOUT: Duration = Duration::from_secs(60);

    fn has_bundle_identifier() -> bool {
        let Some(ns_bundle) = AnyClass::get(c"NSBundle") else {
            return false;
        };
        unsafe {
            let main_bundle: *mut AnyObject = msg_send![ns_bundle, mainBundle];
            if main_bundle.is_null() {
                return false;
            }
            let identifier: *mut AnyObject = msg_send![main_bundle, bundleIdentifier];
            !identifier.is_null()
        }
    }

    fn current_center() -> Option<*mut AnyObject> {
        if !has_bundle_identifier() {
            return None;
        }
        let center_class = AnyClass::get(c"UNUserNotificationCenter")?;
        unsafe {
            let responds: Bool =
                msg_send![center_class, respondsToSelector: sel!(currentNotificationCenter)];
            if !responds.as_bool() {
                return None;
            }
            let center: *mut AnyObject = msg_send![center_class, currentNotificationCenter];
            (!center.is_null()).then_some(center)
        }
    }

    fn map_authorization_status(status: isize) -> NotificationPermissionStatus {
        match status {
            AUTHORIZATION_STATUS_AUTHORIZED
            | AUTHORIZATION_STATUS_PROVISIONAL
            | AUTHORIZATION_STATUS_EPHEMERAL => NotificationPermissionStatus::Granted,
            AUTHORIZATION_STATUS_DENIED => NotificationPermissionStatus::Denied,
            AUTHORIZATION_STATUS_NOT_DETERMINED => NotificationPermissionStatus::NotDetermined,
            _ => NotificationPermissionStatus::Unsupported,
        }
    }

    pub(super) fn query_status() -> NotificationPermissionStatus {
        let Some(center) = current_center() else {
            // Unbundled dev/test runs route through Terminal via notify-rust without UNUserNotificationCenter.
            return NotificationPermissionStatus::Granted;
        };
        let (tx, rx) = mpsc::channel::<NotificationPermissionStatus>();
        let sender = Mutex::new(Some(tx));
        let block = RcBlock::new(move |settings: *mut AnyObject| {
            let status = if settings.is_null() {
                NotificationPermissionStatus::Unsupported
            } else {
                let raw: isize = unsafe { msg_send![settings, authorizationStatus] };
                map_authorization_status(raw)
            };
            if let Ok(mut guard) = sender.lock() {
                if let Some(tx) = guard.take() {
                    let _ = tx.send(status);
                }
            }
        });
        unsafe {
            let _: () = msg_send![center, getNotificationSettingsWithCompletionHandler: &*block];
        }
        rx.recv_timeout(QUERY_TIMEOUT)
            .unwrap_or(NotificationPermissionStatus::NotDetermined)
    }

    pub(super) fn request_status() -> NotificationPermissionStatus {
        let current = query_status();
        if matches!(
            current,
            NotificationPermissionStatus::Granted | NotificationPermissionStatus::Denied
        ) {
            return current;
        }
        let Some(center) = current_center() else {
            return NotificationPermissionStatus::Granted;
        };
        let (tx, rx) = mpsc::channel::<NotificationPermissionStatus>();
        let sender = Mutex::new(Some(tx));
        let block = RcBlock::new(move |granted: Bool, _error: *mut AnyObject| {
            let status = if granted.as_bool() {
                NotificationPermissionStatus::Granted
            } else {
                NotificationPermissionStatus::Denied
            };
            if let Ok(mut guard) = sender.lock() {
                if let Some(tx) = guard.take() {
                    let _ = tx.send(status);
                }
            }
        });
        unsafe {
            let _: () = msg_send![
                center,
                requestAuthorizationWithOptions: REQUEST_OPTIONS,
                completionHandler: &*block
            ];
        }
        rx.recv_timeout(PROMPT_TIMEOUT)
            .unwrap_or_else(|_| query_status())
    }

    pub(super) const SETTINGS_URL: &str =
        "x-apple.systempreferences:com.apple.Notifications-Settings.extension";
}

#[cfg(target_os = "windows")]
mod platform {
    use super::NotificationPermissionStatus;
    use windows::core::w;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};

    pub(super) fn query_status() -> NotificationPermissionStatus {
        let mut value: u32 = 1;
        let mut size = std::mem::size_of::<u32>() as u32;
        let result = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                w!("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\PushNotifications"),
                w!("ToastEnabled"),
                RRF_RT_REG_DWORD,
                None,
                Some((&mut value as *mut u32).cast()),
                Some(&mut size),
            )
        };
        if result.is_ok() && value == 0 {
            NotificationPermissionStatus::Denied
        } else {
            NotificationPermissionStatus::Granted
        }
    }

    pub(super) fn request_status() -> NotificationPermissionStatus {
        query_status()
    }

    pub(super) const SETTINGS_URL: &str = "ms-settings:notifications";
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod platform {
    use super::NotificationPermissionStatus;

    pub(super) fn query_status() -> NotificationPermissionStatus {
        NotificationPermissionStatus::Granted
    }

    pub(super) fn request_status() -> NotificationPermissionStatus {
        NotificationPermissionStatus::Granted
    }

    pub(super) const SETTINGS_URL: &str = "";
}

pub(crate) fn status() -> NotificationPermissionStatus {
    platform::query_status()
}

pub(crate) fn request() -> NotificationPermissionStatus {
    platform::request_status()
}

pub(crate) fn settings_url() -> &'static str {
    platform::SETTINGS_URL
}
