#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
mod unsupported;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "linux")]
pub(crate) use linux::FrontmostApp;
#[cfg(target_os = "macos")]
pub(crate) use macos::FrontmostApp;
#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
pub(crate) use unsupported::FrontmostApp;
#[cfg(target_os = "windows")]
pub(crate) use windows::FrontmostApp;

/// Captures the currently focused external application, returning `None` if Knovum itself
/// is frontmost or if no foreground application can be identified.
pub(crate) fn capture_external() -> Option<FrontmostApp> {
    let app = capture_current()?;
    if app.pid() == std::process::id() {
        return None;
    }
    Some(app)
}

#[cfg(target_os = "macos")]
fn capture_current() -> Option<FrontmostApp> {
    macos::capture_current()
}

#[cfg(target_os = "windows")]
fn capture_current() -> Option<FrontmostApp> {
    windows::capture_current()
}

#[cfg(target_os = "linux")]
fn capture_current() -> Option<FrontmostApp> {
    linux::capture_current()
}

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
fn capture_current() -> Option<FrontmostApp> {
    unsupported::capture_current()
}
