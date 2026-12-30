use std::sync::Mutex;

use serde_json::Value;
use tauri::{
    http::{header, Request, Response, StatusCode},
    Runtime, UriSchemeContext, Url,
};
use uuid::Uuid;

use crate::foundation::app_error::AppError;
use crate::foundation::reader_webview::{READER_PREVIEW_SCHEME, SOURCE_READER_WEBVIEW_LABEL};

pub(super) const MAX_PREVIEW_ASSET_BYTES: usize = 16 * 1024 * 1024;

const PREVIEW_HTML_CSP: &str = "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; frame-ancestors 'none';";
const PREVIEW_SVG_CSP: &str = "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:;";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum AssetPreviewKind {
    Html,
    Svg,
}

impl AssetPreviewKind {
    const fn content_security_policy(self) -> &'static str {
        match self {
            Self::Html => PREVIEW_HTML_CSP,
            Self::Svg => PREVIEW_SVG_CSP,
        }
    }
}

struct ActivePreview {
    token: String,
    kind: AssetPreviewKind,
    bytes: Vec<u8>,
}

static ACTIVE_PREVIEW: Mutex<Option<ActivePreview>> = Mutex::new(None);

fn preview_slot() -> &'static Mutex<Option<ActivePreview>> {
    &ACTIVE_PREVIEW
}

pub(super) fn store_active_preview(kind: AssetPreviewKind, bytes: Vec<u8>) -> String {
    let token = Uuid::new_v4().to_string();
    let mut guard = preview_slot()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    *guard = Some(ActivePreview {
        token: token.clone(),
        kind,
        bytes,
    });
    token
}

pub(super) fn clear_active_preview() {
    let mut guard = preview_slot()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    *guard = None;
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
    build_preview_response(ctx.webview_label(), request.uri().path())
}

pub(super) fn build_preview_response(webview_label: &str, request_path: &str) -> Response<Vec<u8>> {
    if webview_label != SOURCE_READER_WEBVIEW_LABEL {
        return empty_response(StatusCode::FORBIDDEN);
    }
    let requested = request_path.trim_start_matches('/');
    let active = {
        let guard = preview_slot()
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        guard
            .as_ref()
            .filter(|entry| entry.token == requested)
            .map(|entry| (entry.kind, entry.bytes.clone()))
    };
    let Some((kind, bytes)) = active else {
        return empty_response(StatusCode::NOT_FOUND);
    };
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .header(
            header::CONTENT_SECURITY_POLICY,
            kind.content_security_policy(),
        )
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
