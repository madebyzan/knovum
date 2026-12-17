use serde_json::{json, Value};
use tauri::AppHandle;

use super::{
    contracts::{CaptureContent, WebpageSectionInput},
    media_payload::{
        persist_asset_bytes, pick_title, prepare_image_from_url, sanitize_file_name, truncate_utf8,
    },
    url_normalize::normalize_url,
};
use crate::foundation::app_error::AppError;

const MAX_CODE_BYTES: usize = 4 * 1024 * 1024;
pub(super) const MAX_CODE_PREVIEW_BYTES: usize = 512 * 1024;

pub(crate) struct PreparedCapture {
    pub(crate) kind: &'static str,
    pub(crate) title: String,
    pub(crate) width: f64,
    pub(crate) height: f64,
    pub(crate) data: Value,
    pub(crate) created_asset_path: Option<String>,
}

pub(super) fn extract_dedup_url(content: &CaptureContent) -> Result<Option<String>, AppError> {
    let CaptureContent::Webpage {
        url, canonical_url, ..
    } = content
    else {
        return Ok(None);
    };
    let normalized = normalize_url(url)?;
    let canonical = canonical_url
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(normalize_url)
        .transpose()?;
    Ok(Some(canonical.unwrap_or(normalized)))
}

pub(super) async fn prepare(
    app: &AppHandle,
    title_override: Option<&str>,
    tags: &[String],
    content: CaptureContent,
) -> Result<PreparedCapture, AppError> {
    let clean_tags = sanitize_tags(tags)?;
    let mut prepared = match content {
        CaptureContent::Webpage {
            url,
            canonical_url,
            page_title,
            site_name,
            description,
            content_preview,
            sections,
        } => prepare_webpage(
            title_override,
            url,
            canonical_url,
            page_title,
            site_name,
            description,
            content_preview,
            sections,
        )?,
        CaptureContent::Selection {
            text,
            source_url,
            source_title,
            note,
        } => prepare_selection(title_override, text, source_url, source_title, note)?,
        CaptureContent::Note { text, markdown } => prepare_note(title_override, text, markdown)?,
        CaptureContent::Code {
            code,
            language,
            file_name,
        } => prepare_code(app, title_override, code, language, file_name).await?,
        CaptureContent::Image {
            image_url,
            file_name,
        } => prepare_image_from_url(app, title_override, image_url, file_name).await?,
    };
    if !clean_tags.is_empty() {
        prepared.data["tags"] = json!(clean_tags);
    }
    Ok(prepared)
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn prepare_webpage(
    title_override: Option<&str>,
    url: String,
    canonical_url: Option<String>,
    page_title: Option<String>,
    site_name: Option<String>,
    description: Option<String>,
    content_preview: Option<String>,
    sections: Vec<WebpageSectionInput>,
) -> Result<PreparedCapture, AppError> {
    let normalized = normalize_url(&url)?;
    let canonical = canonical_url
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(normalize_url)
        .transpose()?;
    let title = pick_title(title_override, page_title.as_deref(), &normalized);
    let mapped: Vec<Value> = sections
        .into_iter()
        .take(64)
        .filter(|section| !section.text.trim().is_empty())
        .map(|section| {
            let mut item = json!({ "text": section.text.trim() });
            set_optional_field(&mut item, "heading", section.heading.as_deref());
            item
        })
        .collect();
    let has_text = |opt: &Option<String>| opt.as_deref().is_some_and(|v| !v.trim().is_empty());
    let ready = has_text(&page_title)
        || has_text(&description)
        || has_text(&content_preview)
        || !mapped.is_empty();
    let mut data = json!({
        "kind": "website",
        "title": title,
        "url": url.trim(),
        "metadataState": if ready { "ready" } else { "idle" },
    });
    if let Some(ref value) = canonical {
        data["canonicalUrl"] = json!(value);
    }
    set_optional_field(&mut data, "pageTitle", page_title.as_deref());
    set_optional_field(&mut data, "siteName", site_name.as_deref());
    set_optional_field(&mut data, "description", description.as_deref());
    set_optional_field(&mut data, "contentPreview", content_preview.as_deref());
    if !mapped.is_empty() {
        data["websiteSections"] = Value::Array(mapped);
    }
    Ok(PreparedCapture {
        kind: "website",
        title,
        width: 320.0,
        height: 220.0,
        data,
        created_asset_path: None,
    })
}

fn prepare_selection(
    title_override: Option<&str>,
    text: String,
    source_url: Option<String>,
    source_title: Option<String>,
    note: Option<String>,
) -> Result<PreparedCapture, AppError> {
    let excerpt = text.trim();
    if excerpt.is_empty() {
        return Err("Selection text cannot be empty".into());
    }
    let validated_url = source_url
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(normalize_url)
        .transpose()?;
    let fallback = source_title
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| excerpt.lines().next().unwrap_or("Web Selection"));
    let title = pick_title(title_override, Some(fallback), "Web Selection");
    let quoted = excerpt
        .lines()
        .map(|line| format!("> {line}"))
        .collect::<Vec<_>>()
        .join("\n");
    let mut body = format!("# {title}\n\n{quoted}");
    if let Some(comment) = note.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        body.push_str(&format!("\n\n{comment}"));
    }
    if let Some(url) = validated_url {
        let label = source_title
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .unwrap_or(&url);
        body.push_str(&format!("\n\nSource: [{label}]({url})"));
    }
    Ok(PreparedCapture {
        kind: "markdown",
        title: title.clone(),
        width: 280.0,
        height: 200.0,
        data: json!({ "kind": "markdown", "title": title, "text": body }),
        created_asset_path: None,
    })
}

fn prepare_note(
    title_override: Option<&str>,
    text: String,
    markdown: bool,
) -> Result<PreparedCapture, AppError> {
    let content = text.trim();
    if content.is_empty() {
        return Err("Note content cannot be empty".into());
    }
    let fallback = if markdown {
        "Captured Document"
    } else {
        "Captured Note"
    };
    let title = pick_title(title_override, content.lines().next(), fallback);
    if markdown {
        return Ok(PreparedCapture {
            kind: "markdown",
            title: title.clone(),
            width: 280.0,
            height: 200.0,
            data: json!({ "kind": "markdown", "title": title, "text": content }),
            created_asset_path: None,
        });
    }
    Ok(PreparedCapture {
        kind: "note",
        title: title.clone(),
        width: 320.0,
        height: 220.0,
        data: json!({
            "kind": "note",
            "title": title,
            "plainText": content,
            "tiptapContent": crate::spaces::nodes::actions::tiptap_document(content),
        }),
        created_asset_path: None,
    })
}

pub(crate) async fn prepare_code(
    app: &AppHandle,
    title_override: Option<&str>,
    code: String,
    language: String,
    file_name: Option<String>,
) -> Result<PreparedCapture, AppError> {
    if code.trim().is_empty() || code.len() > MAX_CODE_BYTES {
        return Err("Code snippet must be between 1 byte and 4 MiB".into());
    }
    let lang = language.trim();
    if lang.is_empty() || lang.len() > 64 {
        return Err("Code language must be between 1 and 64 characters".into());
    }
    let ext = code_extension(lang);
    let display_name = sanitize_file_name(file_name.as_deref(), &format!("snippet.{ext}"));
    let title = pick_title(title_override, Some(&display_name), &display_name);
    let preview = truncate_utf8(&code, MAX_CODE_PREVIEW_BYTES);
    let (asset_path, source_revision, size) =
        persist_asset_bytes(app.clone(), code.into_bytes(), ext.to_owned()).await?;
    Ok(PreparedCapture {
        kind: "code",
        title: title.clone(),
        width: 340.0,
        height: 240.0,
        data: json!({
            "kind": "code",
            "title": title,
            "assetPath": asset_path.clone(),
            "fileName": display_name,
            "previewText": preview,
            "previewLanguage": lang,
            "sizeBytes": size,
            "sourceRevision": source_revision,
        }),
        created_asset_path: Some(asset_path),
    })
}

fn set_optional_field(object: &mut Value, key: &str, value: Option<&str>) {
    if let Some(trimmed) = value.map(str::trim).filter(|v| !v.is_empty()) {
        object[key] = json!(trimmed);
    }
}

pub(crate) fn sanitize_tags(tags: &[String]) -> Result<Vec<String>, String> {
    if tags.len() > 64 {
        return Err("Capture supports at most 64 tags".into());
    }
    let mut cleaned = Vec::new();
    for tag in tags {
        let trimmed = tag.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.encode_utf16().count() > 80 {
            return Err("Tag exceeds maximum length of 80 characters".into());
        }
        if !cleaned.iter().any(|existing: &String| existing == trimmed) {
            cleaned.push(trimmed.to_owned());
        }
    }
    Ok(cleaned)
}

fn code_extension(language: &str) -> &'static str {
    match language.to_ascii_lowercase().as_str() {
        "rust" | "rs" => "rs",
        "typescript" | "ts" => "ts",
        "javascript" | "js" => "js",
        "python" | "py" => "py",
        "go" => "go",
        "json" => "json",
        "sql" => "sql",
        "html" => "html",
        "css" => "css",
        "bash" | "sh" | "zsh" => "sh",
        "yaml" | "yml" => "yaml",
        "markdown" | "md" => "md",
        _ => "txt",
    }
}
