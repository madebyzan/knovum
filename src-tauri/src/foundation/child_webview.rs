use tauri::{
    webview::WebviewBuilder, AppHandle, LogicalPosition, LogicalSize, Manager, Rect, Url, Webview,
    WebviewUrl,
};

use super::app_error::{AppError, AppErrorCode};
use super::main_window::main_window;
use super::reader_webview::READER_PREVIEW_SCHEME;

#[derive(Debug, Clone, Copy)]
pub(crate) struct ChildWebviewBounds {
    pub position: LogicalPosition<f64>,
    pub size: LogicalSize<f64>,
}

impl ChildWebviewBounds {
    pub(crate) fn to_rect(self) -> Rect {
        Rect {
            position: self.position.into(),
            size: self.size.into(),
        }
    }
}

pub(crate) enum HttpUrlSchemePolicy {
    /// Require an explicit `http://` or `https://` scheme.
    RequireExplicit,
    /// Prepend `https://` when the input omits a scheme, while still rejecting non-HTTP schemes.
    DefaultHttps,
}

pub(crate) enum ChildNavigationPolicy {
    /// Navigate only when the current webview URL differs from the target.
    IfChanged,
    /// Always navigate (e.g., explicit user address-bar submission).
    Always,
}

pub(crate) enum ChildInitialVisibility {
    /// Show immediately on creation and navigation.
    Visible,
    /// Hide a newly created webview until its first document commits; never hide an already
    /// created webview during subsequent in-place navigations.
    HiddenOnCreate,
}

pub(crate) struct ChildWebviewRequest<'a> {
    pub label: &'a str,
    pub target: Url,
    pub bounds: ChildWebviewBounds,
    pub navigation: ChildNavigationPolicy,
    pub initial_visibility: ChildInitialVisibility,
}

fn has_explicit_scheme_prefix(raw: &str) -> bool {
    let Some((scheme, rest)) = raw.split_once(':') else {
        return false;
    };
    if scheme.is_empty()
        || !scheme.as_bytes()[0].is_ascii_alphabetic()
        || !scheme
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'-' | b'.'))
    {
        return false;
    }
    // Distinguish `host:port` (e.g. `localhost:3000`) from non-HTTP schemes (`mailto:`, `file:`,
    // `javascript:`, `tauri://`, etc.).
    let starts_with_port = rest.starts_with(|c: char| c.is_ascii_digit())
        && rest
            .split(&['/', '?', '#'][..])
            .next()
            .is_some_and(|segment| {
                !segment.is_empty() && segment.bytes().all(|b| b.is_ascii_digit())
            });
    !starts_with_port
}

pub(crate) fn parse_http_url(raw: &str, policy: HttpUrlSchemePolicy) -> Result<Url, AppError> {
    let trimmed = raw.trim();
    let lower = trimmed.to_ascii_lowercase();
    let is_http = lower.starts_with("http://") || lower.starts_with("https://");
    let candidate = match policy {
        HttpUrlSchemePolicy::RequireExplicit => trimmed.to_owned(),
        HttpUrlSchemePolicy::DefaultHttps => {
            if is_http || has_explicit_scheme_prefix(trimmed) {
                trimmed.to_owned()
            } else {
                format!("https://{trimmed}")
            }
        }
    };
    let parsed = Url::parse(&candidate).map_err(|_| {
        AppError::new(
            AppErrorCode::InvalidArgument,
            "A valid HTTP(S) URL is required",
        )
    })?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err(AppError::new(
            AppErrorCode::InvalidArgument,
            "Only HTTP and HTTPS URLs are supported",
        ));
    }
    if is_internal_localhost_host(parsed.host_str()) {
        return Err(AppError::new(
            AppErrorCode::InvalidArgument,
            "Internal application hosts are not allowed",
        ));
    }
    Ok(parsed)
}

pub(crate) fn is_app_internal_localhost_host(host: Option<&str>) -> bool {
    let Some(raw) = host else {
        return false;
    };
    let normalized = raw.trim_end_matches('.');
    normalized.eq_ignore_ascii_case("tauri.localhost")
        || normalized.eq_ignore_ascii_case("asset.localhost")
        || normalized.eq_ignore_ascii_case("ipc.localhost")
}

fn is_internal_localhost_host(host: Option<&str>) -> bool {
    if is_app_internal_localhost_host(host) {
        return true;
    }
    let Some(raw) = host else {
        return false;
    };
    let normalized = raw.trim_end_matches('.');
    normalized
        .strip_suffix(".localhost")
        .or_else(|| normalized.strip_suffix(".LOCALHOST"))
        .is_some_and(|prefix| prefix.eq_ignore_ascii_case(READER_PREVIEW_SCHEME))
}

/// Canonical navigation allowlist for space browser webviews: permits normal web browser
/// schemes while blocking local file access, Knovum internal schemes/hosts, and arbitrary OS URL
/// handlers.
pub(crate) fn is_allowed_space_browser_url(url: &Url) -> bool {
    match url.scheme() {
        "http" | "https" => !is_internal_localhost_host(url.host_str()),
        "about" | "javascript" | "data" | "mailto" | "tel" => true,
        "blob" => Url::parse(url.path()).is_ok_and(|inner| {
            matches!(inner.scheme(), "http" | "https")
                && !is_internal_localhost_host(inner.host_str())
        }),
        _ => false,
    }
}

pub(crate) fn resolve_bounds(
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<ChildWebviewBounds, AppError> {
    if !x.is_finite() || !y.is_finite() || !width.is_finite() || !height.is_finite() {
        return Err(AppError::new(
            AppErrorCode::InvalidArgument,
            "Webview bounds must be finite numbers",
        ));
    }
    Ok(ChildWebviewBounds {
        position: LogicalPosition::new(x.max(0.0), y.max(0.0)),
        size: LogicalSize::new(width.max(1.0), height.max(1.0)),
    })
}

fn clamp_bounds_to_window(app: &AppHandle, bounds: ChildWebviewBounds) -> ChildWebviewBounds {
    let Some(window) = main_window(app) else {
        return bounds;
    };
    let Ok(inner) = window.inner_size() else {
        return bounds;
    };
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let max_w = (f64::from(inner.width) / scale).max(1.0);
    let max_h = (f64::from(inner.height) / scale).max(1.0);
    let x = bounds.position.x.clamp(0.0, (max_w - 1.0).max(0.0));
    let y = bounds.position.y.clamp(0.0, (max_h - 1.0).max(0.0));
    let width = bounds.size.width.min((max_w - x).max(1.0)).max(1.0);
    let height = bounds.size.height.min((max_h - y).max(1.0)).max(1.0);
    ChildWebviewBounds {
        position: LogicalPosition::new(x, y),
        size: LogicalSize::new(width, height),
    }
}

pub(crate) fn op_failed(error: impl ToString) -> AppError {
    AppError::new(AppErrorCode::OperationFailed, error.to_string())
}

pub(crate) fn set_atomic_bounds(
    webview: &Webview,
    bounds: ChildWebviewBounds,
) -> Result<(), AppError> {
    let clamped = clamp_bounds_to_window(webview.app_handle(), bounds);
    webview.set_bounds(clamped.to_rect()).map_err(op_failed)
}

pub(crate) fn show_at_bounds(
    webview: &Webview,
    bounds: ChildWebviewBounds,
) -> Result<(), AppError> {
    set_atomic_bounds(webview, bounds)?;
    webview.show().map_err(op_failed)
}

pub(crate) fn show_or_create_child_webview<F>(
    app: &AppHandle,
    request: ChildWebviewRequest<'_>,
    configure: F,
) -> Result<(), AppError>
where
    F: FnOnce(WebviewBuilder<tauri::Wry>) -> Result<WebviewBuilder<tauri::Wry>, AppError>,
{
    let bounds = clamp_bounds_to_window(app, request.bounds);
    if let Some(existing) = app.get_webview(request.label) {
        set_atomic_bounds(&existing, bounds)?;
        let should_navigate = match request.navigation {
            ChildNavigationPolicy::Always => true,
            ChildNavigationPolicy::IfChanged => {
                existing.url().ok().as_ref() != Some(&request.target)
            }
        };
        if should_navigate {
            existing.navigate(request.target).map_err(op_failed)?;
        }
        if matches!(request.initial_visibility, ChildInitialVisibility::Visible) {
            existing.show().map_err(op_failed)?;
        }
        return Ok(());
    }

    let window = main_window(app).ok_or_else(|| op_failed("Main window is unavailable"))?;
    let builder = configure(
        WebviewBuilder::new(request.label, WebviewUrl::External(request.target))
            .accept_first_mouse(true)
            .disable_drag_drop_handler(),
    )?;
    let created = window
        .add_child(builder, bounds.position, bounds.size)
        .map_err(op_failed)?;
    if matches!(
        request.initial_visibility,
        ChildInitialVisibility::HiddenOnCreate
    ) {
        let _ = created.hide();
    }
    Ok(())
}

#[cfg(test)]
#[path = "tests/child_webview.rs"]
mod tests;
