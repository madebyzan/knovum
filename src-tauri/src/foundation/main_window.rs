use tauri::{AppHandle, Manager, Runtime, Webview, Window};

pub(crate) const MAIN_WINDOW_LABEL: &str = "main";

/// Resolves the main desktop `Window` handle.
///
/// The main window hosts dynamically attached child webviews (see `foundation::child_webview`),
/// so Tauri v2's `get_webview_window("main")` returns `None` whenever a child webview is attached.
/// Window-level operations (`show`, `hide`, `set_focus`, `is_visible`, `is_focused`,
/// `set_progress_bar`, `add_child`) must resolve the `Window` via `get_window`.
pub(crate) fn main_window<R: Runtime>(app: &AppHandle<R>) -> Option<Window<R>> {
    app.get_window(MAIN_WINDOW_LABEL)
}

/// Resolves the primary renderer `Webview` hosted inside the main desktop window.
///
/// Webview-level operations (`eval`) must resolve the `Webview` via `get_webview` rather than
/// `get_webview_window`, which returns `None` once any child webview is attached.
pub(crate) fn main_webview<R: Runtime>(app: &AppHandle<R>) -> Option<Webview<R>> {
    app.get_webview(MAIN_WINDOW_LABEL)
}
