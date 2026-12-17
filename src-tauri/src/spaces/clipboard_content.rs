use std::path::Path;

use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine};
use clipboard_rs::{
    common::RustImage, Clipboard, ClipboardContent, ClipboardContext, ContentFormat,
};
use tauri::Webview;
use tauri_plugin_fs::FsExt;

use crate::foundation::app_error::AppError;

const MAX_CLIPBOARD_IMAGE_BYTES: usize = 10 * 1024 * 1024;

#[derive(serde::Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub(crate) struct SpaceClipboardContent {
    html: Option<String>,
    text: Option<String>,
    image_data_url: Option<String>,
    image_width: Option<u32>,
    image_height: Option<u32>,
    files: Vec<String>,
}

#[tauri::command]
pub(crate) async fn read_space_clipboard_content(
    webview: Webview,
) -> Result<SpaceClipboardContent, AppError> {
    let content = crate::foundation::blocking::run(read_content).await?;
    authorize_clipboard_files(&webview, &content.files);
    Ok(content)
}

fn authorize_clipboard_files(webview: &Webview, files: &[String]) {
    if files.is_empty() {
        return;
    }
    let scope = webview.fs_scope();
    for raw_path in files {
        let path = Path::new(raw_path);
        if path.is_file() {
            if let Err(error) = scope.allow_file(path) {
                log::warn!(
                    "failed to authorize clipboard file {}: {error}",
                    path.display()
                );
            }
        }
    }
}

fn read_content() -> Result<SpaceClipboardContent, String> {
    let clipboard = ClipboardContext::new().map_err(|error| error.to_string())?;
    #[cfg(target_os = "macos")]
    let formats = [
        ContentFormat::Html,
        ContentFormat::Text,
        ContentFormat::Image,
        ContentFormat::Files,
        ContentFormat::Other("public.url".into()),
    ];
    #[cfg(not(target_os = "macos"))]
    let formats = [
        ContentFormat::Html,
        ContentFormat::Text,
        ContentFormat::Image,
        ContentFormat::Files,
    ];
    let contents = clipboard.get(&formats).map_err(|error| error.to_string())?;
    let mut clipboard_content = SpaceClipboardContent {
        html: None,
        text: None,
        image_data_url: None,
        image_width: None,
        image_height: None,
        files: Vec::new(),
    };
    for content in contents {
        match content {
            ClipboardContent::Html(html) => clipboard_content.html = Some(html),
            ClipboardContent::Text(text) => clipboard_content.text = Some(text),
            ClipboardContent::Files(files) => {
                clipboard_content.files = files
                    .into_iter()
                    .filter(|path| !path.trim().is_empty())
                    .collect();
            }
            ClipboardContent::Image(image_data) => {
                let (width, height) = image_data.get_size();
                if let Ok(png) = image_data.to_png() {
                    let bytes = png.get_bytes();
                    if !bytes.is_empty() && bytes.len() <= MAX_CLIPBOARD_IMAGE_BYTES {
                        let encoded = BASE64_STANDARD.encode(bytes);
                        clipboard_content.image_data_url =
                            Some(format!("data:image/png;base64,{encoded}"));
                        clipboard_content.image_width = Some(width);
                        clipboard_content.image_height = Some(height);
                    }
                }
            }
            #[cfg(target_os = "macos")]
            ClipboardContent::Other(format, bytes) if format == "public.url" => {
                let empty_text = clipboard_content
                    .text
                    .as_deref()
                    .is_none_or(|text| text.trim().is_empty());
                if empty_text {
                    clipboard_content.text =
                        Some(String::from_utf8(bytes).map_err(|error| error.to_string())?);
                }
            }
            _ => {}
        }
    }
    Ok(clipboard_content)
}
