use std::{fs, path::Path};

use serde_json::Value;
use tauri::AppHandle;

use super::contracts::{PublishAssetKind, PublishSourceAsset, PublishSourceCitation};
use crate::spaces::assets::access;

pub(super) const MAX_EXCERPT_CHARS: usize = 320;
const STRIPPED_MEDIA_EXTS: &[&str] = &[
    ".mp4", ".mov", ".webm", ".m4v", ".mkv", ".png", ".jpg", ".jpeg", ".jfif", ".webp", ".gif",
    ".mp3", ".wav", ".m4a", ".pdf",
];

pub(super) fn clean_str(data: &Value, key: &str) -> String {
    data.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("")
        .to_owned()
}

pub(super) fn truncate_excerpt(raw: &str, max_chars: usize) -> String {
    let compact = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if compact.chars().count() <= max_chars {
        return compact;
    }
    let prefix: String = compact.chars().take(max_chars.saturating_sub(1)).collect();
    format!("{prefix}…")
}

fn strip_media_extension(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    for ext in STRIPPED_MEDIA_EXTS {
        if lower.ends_with(ext) && raw.len() > ext.len() {
            return raw[..raw.len() - ext.len()].trim().to_owned();
        }
    }
    raw.to_owned()
}

pub(super) fn extract_node_title(kind: &str, data: &Value) -> String {
    for key in ["title", "pageTitle", "name", "fileName", "url"] {
        let candidate = clean_str(data, key);
        if !candidate.is_empty() {
            return if matches!(kind, "video" | "image" | "audio" | "file") {
                strip_media_extension(&candidate)
            } else {
                candidate
            };
        }
    }
    kind.to_owned()
}

pub(super) fn extract_website_sections(data: &Value) -> String {
    let Some(sections) = data.get("sections").and_then(Value::as_array) else {
        return String::new();
    };
    let mut blocks = Vec::new();
    for section in sections {
        let heading = clean_str(section, "heading");
        let text = clean_str(section, "text");
        if heading.is_empty() && text.is_empty() {
            continue;
        }
        if heading.is_empty() {
            blocks.push(text);
        } else if text.is_empty() {
            blocks.push(format!("## {heading}"));
        } else {
            blocks.push(format!("## {heading}\n\n{text}"));
        }
    }
    blocks.join("\n\n")
}

fn extract_media_knowledge_text(data: &Value) -> String {
    if let Some(summary) = data
        .get("mediaKnowledge")
        .and_then(|mk| mk.get("summary"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return summary.to_owned();
    }
    if let Some(transcript) = data
        .get("mediaAnalysis")
        .and_then(|ma| ma.get("transcript"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return transcript.to_owned();
    }
    String::new()
}

pub(super) fn extract_markdown_or_text(kind: &str, data: &Value) -> String {
    if matches!(kind, "video" | "audio") {
        let media_text = extract_media_knowledge_text(data);
        if !media_text.is_empty() {
            return media_text;
        }
        return clean_str(data, "description");
    }
    if kind == "image" {
        return clean_str(data, "description");
    }
    for key in [
        "markdown",
        "plainText",
        "text",
        "extractedText",
        "content",
        "body",
        "excerpt",
        "description",
        "summary",
        "code",
    ] {
        let value = clean_str(data, key);
        if !value.is_empty() {
            return value;
        }
    }
    let web_sections = extract_website_sections(data);
    if !web_sections.is_empty() {
        return web_sections;
    }
    if let Some(props) = data.get("properties").and_then(Value::as_object) {
        let lines: Vec<String> = props
            .iter()
            .filter_map(|(k, v)| match v {
                Value::String(s) if !s.trim().is_empty() => Some(format!("- {k}: {}", s.trim())),
                Value::Number(n) => Some(format!("- {k}: {n}")),
                Value::Bool(b) => Some(format!("- {k}: {b}")),
                _ => None,
            })
            .collect();
        if !lines.is_empty() {
            return lines.join("\n");
        }
    }
    String::new()
}

pub(super) fn is_private_node_kind(kind: &str) -> bool {
    matches!(kind, "credential" | "file" | "audio" | "video")
}

pub(super) fn infer_media_mime(path: &Path, fallback: &str) -> String {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("png") => "image/png".to_owned(),
        Some("jpg" | "jpeg" | "jfif") => "image/jpeg".to_owned(),
        Some("webp") => "image/webp".to_owned(),
        Some("gif") => "image/gif".to_owned(),
        Some("svg") => "image/svg+xml".to_owned(),
        Some("mp4" | "m4v") => "video/mp4".to_owned(),
        Some("mov") => "video/quicktime".to_owned(),
        Some("webm") => "video/webm".to_owned(),
        _ if !fallback.is_empty() => fallback.to_owned(),
        _ => "application/octet-stream".to_owned(),
    }
}

fn extract_duration_seconds(data: &Value) -> Option<u64> {
    if let Some(secs) = data.get("durationSeconds").and_then(Value::as_u64) {
        return Some(secs);
    }
    data.get("mediaAnalysis")
        .and_then(|ma| ma.get("durationMs"))
        .and_then(Value::as_u64)
        .map(|ms| (ms + 500) / 1000)
}

fn extract_dimension(data: &Value, keys: &[&str]) -> Option<u32> {
    keys.iter()
        .find_map(|k| data.get(*k).and_then(Value::as_u64))
        .and_then(|v| u32::try_from(v).ok())
}

pub(super) fn extract_media_assets(
    app: Option<&AppHandle>,
    node_id: &str,
    data: &Value,
) -> Vec<PublishSourceAsset> {
    let Some(raw_path) = ["assetPath", "previewImagePath"]
        .into_iter()
        .map(|k| clean_str(data, k))
        .find(|v| !v.is_empty())
    else {
        return Vec::new();
    };
    let resolved_path = if let Some(app_handle) = app {
        let Ok(canonical) = access::authorize_spaces_asset(app_handle, Path::new(&raw_path)) else {
            return Vec::new();
        };
        canonical
    } else {
        std::path::PathBuf::from(&raw_path)
    };
    let mime = infer_media_mime(&resolved_path, &clean_str(data, "mimeType"));
    let asset_kind = if mime.starts_with("video/") {
        PublishAssetKind::Video
    } else if mime.starts_with("image/") {
        PublishAssetKind::Image
    } else {
        return Vec::new();
    };
    let byte_size = fs::metadata(&resolved_path)
        .map(|m| m.len())
        .or_else(|_| data.get("sizeBytes").and_then(Value::as_u64).ok_or(()))
        .unwrap_or(0);
    let file_name = clean_str(data, "fileName");
    let resolved_name = if file_name.is_empty() {
        resolved_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(if asset_kind == PublishAssetKind::Video {
                "video.mp4"
            } else {
                "image.png"
            })
            .to_owned()
    } else {
        file_name
    };
    let preview_path = clean_str(data, "previewPath");
    let thumbnail_path = if preview_path.is_empty() {
        None
    } else if let Some(app_handle) = app {
        access::authorize_spaces_asset(app_handle, Path::new(&preview_path))
            .ok()
            .map(|p| p.to_string_lossy().into_owned())
    } else {
        Some(preview_path)
    };

    vec![PublishSourceAsset {
        asset_id: format!("node-asset-{node_id}"),
        node_id: node_id.to_owned(),
        file_name: resolved_name,
        mime_type: mime,
        width: extract_dimension(data, &["intrinsicWidth", "naturalWidth", "width"]),
        height: extract_dimension(data, &["intrinsicHeight", "naturalHeight", "height"]),
        duration_seconds: if asset_kind == PublishAssetKind::Video {
            extract_duration_seconds(data)
        } else {
            None
        },
        thumbnail_path,
        byte_size,
        asset_path: resolved_path.to_string_lossy().into_owned(),
        kind: asset_kind,
    }]
}

pub(super) fn extract_source_attributions(
    node_id: &str,
    kind: &str,
    title: &str,
    data: &Value,
) -> (Vec<String>, Vec<PublishSourceCitation>) {
    let mut quotes = Vec::new();
    let mut citations = Vec::new();
    let url = clean_str(data, "url");
    let summary = ["summary", "excerpt", "description"]
        .into_iter()
        .map(|k| clean_str(data, k))
        .find(|v| !v.is_empty())
        .unwrap_or_default();
    if !url.is_empty() && (url.starts_with("http://") || url.starts_with("https://")) {
        citations.push(PublishSourceCitation {
            label: title.to_owned(),
            url: Some(url),
            source_node_id: node_id.to_owned(),
            quoted_text: if summary.is_empty() {
                None
            } else {
                Some(truncate_excerpt(&summary, MAX_EXCERPT_CHARS))
            },
        });
    }
    if kind == "website" {
        let sections = extract_website_sections(data);
        if !sections.is_empty() {
            quotes.push(sections);
        } else if !summary.is_empty() {
            quotes.push(summary);
        }
    }
    if let Some(transcript) = data.get("transcriptText").and_then(Value::as_str) {
        if !transcript.trim().is_empty() {
            quotes.push(transcript.trim().to_owned());
        }
    }
    (quotes, citations)
}
