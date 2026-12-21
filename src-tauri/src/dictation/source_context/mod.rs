#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "macos")]
use macos as platform;
#[cfg(target_os = "windows")]
use windows as platform;

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
compile_error!("dictation source_context is only compiled for supported desktop targets");

pub(crate) fn active_application_name() -> Option<String> {
    platform::active_application_name()
}
