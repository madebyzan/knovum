use std::sync::{Mutex, OnceLock};

use serde_json::Value;
use tauri::{
    http::{header, Request, Response, StatusCode},
    Runtime, UriSchemeContext, Url,
};
use uuid::Uuid;

use crate::desktop::{READER_PREVIEW_SCHEME, SOURCE_READER_WEBVIEW_LABEL};
use crate::foundation::app_error::AppError;

pub(super) const MAX_PREVIEW_ASSET_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum AssetPreviewKind {
    Html,
    Svg,
}

struct ActivePreview {
    token: String,
    bytes: Vec<u8>,
}

static ACTIVE_PREVIEW: OnceLock<Mutex<Option<ActivePreview>>> = OnceLock::new();

fn preview_slot() -> &'static Mutex<Option<ActivePreview>> {
    ACTIVE_PREVIEW.get_or_init(|| Mutex::new(None))
}

pub(super) fn store_active_preview(bytes: Vec<u8>) -> String {
    let token = Uuid::new_v4().to_string();
    if let Ok(mut guard) = preview_slot().lock() {
        *guard = Some(ActivePreview {
            token: token.clone(),
            bytes,
        });
    }
    token
}

pub(super) fn clear_active_preview() {
    if let Ok(mut guard) = preview_slot().lock() {
        *guard = None;
    }
}

pub(super) fn preview_document_url(token: &str) -> Result<Url, AppError> {
    #[cfg(target_os = "windows")]
    let raw = format!("http://{READER_PREVIEW_SCHEME}.localhost/{token}");
    #[cfg(not(target_os = "windows"))]
    let raw = format!("{READER_PREVIEW_SCHEME}://localhost/{token}");
    Url::parse(&raw).map_err(|error| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::OperationFailed,
            error.to_string(),
        )
    })
}

fn empty_response(status: StatusCode) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .body(Vec::new())
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

/// Serves Space-authorized HTML/SVG previews strictly to the isolated child reader WebView.
pub fn handle_preview_protocol<R: Runtime>(
    ctx: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    if ctx.webview_label() != SOURCE_READER_WEBVIEW_LABEL {
        return empty_response(StatusCode::FORBIDDEN);
    }
    let requested = request.uri().path().trim_start_matches('/');
    let body = preview_slot().lock().ok().and_then(|guard| {
        guard
            .as_ref()
            .filter(|active| active.token == requested)
            .map(|active| active.bytes.clone())
    });
    let Some(bytes) = body else {
        return empty_response(StatusCode::NOT_FOUND);
    };
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .body(bytes)
        .unwrap_or_else(|_| empty_response(StatusCode::INTERNAL_SERVER_ERROR))
}

pub(super) fn resolve_preview_kind(payload: &Value) -> Result<AssetPreviewKind, AppError> {
    let kind = payload.get("kind").and_then(Value::as_str).unwrap_or("");
    if !matches!(kind, "code" | "file") {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidArgument,
            "Only HTML and SVG Space assets can be previewed in the reader webview",
        ));
    }
    let name = payload
        .get("fileName")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_ascii_lowercase();
    let lang = payload
        .get("previewLanguage")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    if matches!(lang.as_str(), "html" | "htm" | "xhtml")
        || name.ends_with(".html")
        || name.ends_with(".htm")
        || name.ends_with(".xhtml")
    {
        return Ok(AssetPreviewKind::Html);
    }
    if lang == "svg" || name.ends_with(".svg") {
        return Ok(AssetPreviewKind::Svg);
    }
    Err(AppError::new(
        crate::foundation::app_error::AppErrorCode::InvalidArgument,
        "Only HTML and SVG Space assets can be previewed in the reader webview",
    ))
}

fn has_html_document_tag(source: &str) -> bool {
    let head = source
        .trim_start_matches('\u{feff}')
        .trim_start()
        .get(..512)
        .unwrap_or(source)
        .to_ascii_lowercase();
    head.contains("<!doctype") || head.contains("<html")
}

pub(super) fn build_preview_html(
    kind: AssetPreviewKind,
    bytes: Vec<u8>,
) -> Result<Vec<u8>, AppError> {
    if bytes.is_empty() || bytes.len() > MAX_PREVIEW_ASSET_BYTES {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidArgument,
            "Preview asset must be non-empty and under 16 MB",
        ));
    }
    let source = String::from_utf8(bytes).map_err(|_| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::InvalidArgument,
            "Preview asset must be valid UTF-8",
        )
    })?;
    let rendered = match kind {
        AssetPreviewKind::Svg => format!(
            "<!doctype html><html><head><meta charset=\"utf-8\"><style>html,body{{margin:0;min-height:100%;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:#fff}}svg{{max-width:100%;max-height:calc(100vh - 48px);height:auto}}</style></head><body>{}</body></html>",
            source.trim()
        ),
        AssetPreviewKind::Html if has_html_document_tag(&source) => source,
        AssetPreviewKind::Html => format!(
            "<!doctype html><html><head><meta charset=\"utf-8\"><style>body{{margin:24px;font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;line-height:1.6;color:#1f2328;background:#fff}}</style></head><body>{source}</body></html>"
        ),
    };
    Ok(rendered.into_bytes())
}
