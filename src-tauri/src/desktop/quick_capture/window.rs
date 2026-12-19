use tauri::{
    AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, Runtime, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

pub(crate) const QUICK_CAPTURE_WINDOW_LABEL: &str = "quick-capture";

const PANEL_WIDTH: f64 = 580.0;
const PANEL_DEFAULT_HEIGHT: f64 = 156.0;
const PANEL_MIN_HEIGHT: f64 = 120.0;
const PANEL_MAX_HEIGHT: f64 = 440.0;
const TOP_OFFSET_RATIO: f64 = 0.20;
const SCREEN_MARGIN_PX: i32 = 24;

pub(super) fn ensure_window<R: Runtime>(app: &AppHandle<R>) -> Result<WebviewWindow<R>, String> {
    if let Some(existing) = app.get_webview_window(QUICK_CAPTURE_WINDOW_LABEL) {
        return Ok(existing);
    }
    let window = WebviewWindowBuilder::new(
        app,
        QUICK_CAPTURE_WINDOW_LABEL,
        WebviewUrl::App("quick-capture.html".into()),
    )
    .title("Quick Capture")
    .inner_size(PANEL_WIDTH, PANEL_DEFAULT_HEIGHT)
    .resizable(false)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .visible(false)
    .focused(false)
    .shadow(true)
    .build()
    .map_err(|error| error.to_string())?;

    configure_platform_window(&window);
    Ok(window)
}

pub(super) fn resize<R: Runtime>(window: &WebviewWindow<R>, height_px: f64) -> Result<(), String> {
    if !height_px.is_finite() {
        return Ok(());
    }
    let clamped = height_px.round().clamp(PANEL_MIN_HEIGHT, PANEL_MAX_HEIGHT);
    window
        .set_size(LogicalSize::new(PANEL_WIDTH, clamped))
        .map_err(|error| error.to_string())?;
    invalidate_platform_shadow(window);
    Ok(())
}

pub(super) fn position_on_cursor_monitor<R: Runtime>(
    app: &AppHandle<R>,
    window: &WebviewWindow<R>,
) {
    let Some(monitor) = monitor_at_cursor(app) else {
        return;
    };
    let scale = monitor.scale_factor();
    let panel_width = (PANEL_WIDTH * scale).round() as i32;
    let panel_height = window
        .outer_size()
        .map(|size| size.height as i32)
        .unwrap_or_else(|_| (PANEL_DEFAULT_HEIGHT * scale).round() as i32);

    let area = monitor.work_area();
    let area_x = area.position.x;
    let area_y = area.position.y;
    let area_w = area.size.width as i32;
    let area_h = area.size.height as i32;

    let x = area_x + ((area_w - panel_width) / 2).max(SCREEN_MARGIN_PX);
    let desired_y = area_y + ((area_h as f64) * TOP_OFFSET_RATIO).round() as i32;
    let max_y = (area_y + area_h - panel_height - SCREEN_MARGIN_PX).max(area_y + SCREEN_MARGIN_PX);
    let y = desired_y.clamp(area_y + SCREEN_MARGIN_PX, max_y);

    if let Err(error) = window.set_position(PhysicalPosition::new(x, y)) {
        log::warn!("failed to position quick-capture window: {error}");
    }
}

fn monitor_at_cursor<R: Runtime>(app: &AppHandle<R>) -> Option<Monitor> {
    if let (Ok(cursor), Ok(monitors)) = (app.cursor_position(), app.available_monitors()) {
        for monitor in monitors {
            let pos = monitor.position();
            let size = monitor.size();
            let inside_x =
                cursor.x >= pos.x as f64 && cursor.x < (pos.x + size.width as i32) as f64;
            let inside_y =
                cursor.y >= pos.y as f64 && cursor.y < (pos.y + size.height as i32) as f64;
            if inside_x && inside_y {
                return Some(monitor);
            }
        }
    }
    app.primary_monitor().ok().flatten()
}

#[cfg(target_os = "macos")]
fn configure_platform_window<R: Runtime>(window: &WebviewWindow<R>) {
    use objc2::{
        class, msg_send,
        runtime::{AnyObject, Bool},
    };

    // NSWindowCollectionBehaviorCanJoinAllSpaces (1 << 0) | FullScreenAuxiliary (1 << 8)
    // Allows Quick Capture to appear over fullscreen apps without switching macOS Spaces.
    const JOIN_ALL_SPACES_AND_FULLSCREEN_AUXILIARY: usize = (1 << 0) | (1 << 8);
    const PANEL_CORNER_RADIUS: f64 = 14.0;

    if let Ok(raw_window) = window.ns_window() {
        let ns_window = raw_window.cast::<AnyObject>();
        if !ns_window.is_null() {
            unsafe {
                let clear: *mut AnyObject = msg_send![class!(NSColor), clearColor];
                let _: () = msg_send![
                    ns_window,
                    setCollectionBehavior: JOIN_ALL_SPACES_AND_FULLSCREEN_AUXILIARY
                ];
                let _: () = msg_send![ns_window, setOpaque: Bool::NO];
                let _: () = msg_send![ns_window, setBackgroundColor: clear];
                let _: () = msg_send![ns_window, setHasShadow: Bool::YES];

                let content_view: *mut AnyObject = msg_send![ns_window, contentView];
                if !content_view.is_null() {
                    let _: () = msg_send![content_view, setWantsLayer: Bool::YES];
                    let layer: *mut AnyObject = msg_send![content_view, layer];
                    if !layer.is_null() {
                        let _: () = msg_send![layer, setCornerRadius: PANEL_CORNER_RADIUS];
                        let _: () = msg_send![layer, setMasksToBounds: Bool::YES];
                    }
                }
                let _: () = msg_send![ns_window, invalidateShadow];
            }
        }
    }
}

#[cfg(not(target_os = "macos"))]
fn configure_platform_window<R: Runtime>(_window: &WebviewWindow<R>) {}

#[cfg(target_os = "macos")]
fn invalidate_platform_shadow<R: Runtime>(window: &WebviewWindow<R>) {
    use objc2::{msg_send, runtime::AnyObject};

    if let Ok(raw_window) = window.ns_window() {
        let ns_window = raw_window.cast::<AnyObject>();
        if !ns_window.is_null() {
            unsafe {
                let _: () = msg_send![ns_window, invalidateShadow];
            }
        }
    }
}

#[cfg(not(target_os = "macos"))]
fn invalidate_platform_shadow<R: Runtime>(_window: &WebviewWindow<R>) {}
