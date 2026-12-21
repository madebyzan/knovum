#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "macos")]
use macos as platform;
#[cfg(target_os = "windows")]
use windows as platform;

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
compile_error!("dictation source_context is only compiled for supported desktop targets");

#[cfg(any(target_os = "macos", target_os = "windows"))]
pub(crate) fn active_application_name() -> Option<String> {
    platform::active_application_name()
}

#[cfg(target_os = "linux")]
pub(crate) const fn active_application_name() -> Option<String> {
    None
}
