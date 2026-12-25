use tauri::{
    webview::WebviewBuilder, AppHandle, LogicalPosition, LogicalSize, Manager, Url, WebviewUrl,
};

use super::requests::EmbeddedPublishBounds;

const MAIN_WINDOW_LABEL: &str = "main";

pub(crate) fn embedded_label(tab_id: &str) -> String {
    let clean: String = tab_id
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .take(36)
        .collect();
    format!(
        "{}{}",
        crate::foundation::reader_webview::PUBLISH_DOCK_WEBVIEW_PREFIX,
        if clean.is_empty() { "tab" } else { &clean }
    )
}

fn parse_http_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    let with_scheme = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_owned()
    } else {
        format!("https://{trimmed}")
    };
    let parsed =
        Url::parse(&with_scheme).map_err(|_| "A valid HTTP(S) URL is required".to_owned())?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err("Only HTTP and HTTPS URLs are supported".to_owned());
    }
    Ok(parsed)
}

fn resolve_bounds(
    bounds: &EmbeddedPublishBounds,
) -> Result<(LogicalPosition<f64>, LogicalSize<f64>), String> {
    if !bounds.x.is_finite()
        || !bounds.y.is_finite()
        || !bounds.width.is_finite()
        || !bounds.height.is_finite()
    {
        return Err("Browser bounds must be finite numbers".to_owned());
    }
    Ok((
        LogicalPosition::new(bounds.x.max(0.0), bounds.y.max(0.0)),
        LogicalSize::new(bounds.width.max(1.0), bounds.height.max(1.0)),
    ))
}

#[cfg(target_os = "macos")]
fn dock_store_identifier() -> [u8; 16] {
    *b"knovum-pub-dock1"
}

pub(crate) fn show_child_webview(
    app: &AppHandle,
    tab_id: &str,
    raw_url: &str,
    bounds: &EmbeddedPublishBounds,
) -> Result<(), String> {
    let target = parse_http_url(raw_url)?;
    let (position, size) = resolve_bounds(bounds)?;
    let label = embedded_label(tab_id);

    if let Some(existing) = app.get_webview(&label) {
        existing.set_position(position).map_err(|e| e.to_string())?;
        existing.set_size(size).map_err(|e| e.to_string())?;
        if existing.url().ok().as_ref() != Some(&target) {
            existing.navigate(target).map_err(|e| e.to_string())?;
        }
        existing.show().map_err(|e| e.to_string())?;
        return Ok(());
    }

    let window = app
        .get_window(MAIN_WINDOW_LABEL)
        .ok_or_else(|| "Main window is unavailable".to_owned())?;
    let mut builder =
        WebviewBuilder::new(&label, WebviewUrl::External(target)).disable_drag_drop_handler();

    #[cfg(target_os = "macos")]
    {
        builder = builder.data_store_identifier(dock_store_identifier());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let profile_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("publish-profiles")
            .join("dock");
        let _ = std::fs::create_dir_all(&profile_dir);
        builder = builder.data_directory(profile_dir);
    }

    window
        .add_child(builder, position, size)
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub(crate) fn sync_embedded_bounds(
    app: &AppHandle,
    tab_id: &str,
    bounds: &EmbeddedPublishBounds,
    visible: bool,
) -> Result<(), String> {
    let label = embedded_label(tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    if !visible {
        webview.hide().map_err(|e| e.to_string())?;
        return Ok(());
    }
    let (position, size) = resolve_bounds(bounds)?;
    webview.set_position(position).map_err(|e| e.to_string())?;
    webview.set_size(size).map_err(|e| e.to_string())?;
    webview.show().map_err(|e| e.to_string())?;
    Ok(())
}
