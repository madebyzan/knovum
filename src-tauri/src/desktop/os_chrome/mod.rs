#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
mod unsupported;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "linux")]
use linux as os;
#[cfg(target_os = "macos")]
use macos as os;
#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
use unsupported as os;
#[cfg(target_os = "windows")]
use windows as os;

pub(super) use os::{
    ensure_tray_installed, handle_main_window_close_requested, handle_reopen_event,
    rebuild_locale_chrome, set_workspace_menu_state, update_tray_recent_spaces,
};
