use serde_json::Value;

use super::super::contracts::PublishSourceCitation;

pub(super) const MAX_EXCERPT_CHARS: usize = 320;
const MAX_TRANSCRIPT_CHARS: usize = 12_000;
const MAX_CODE_PREVIEW_CHARS: usize = 8_000;
const MAX_FOLDER_ENTRIES: usize = 40;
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

fn first_non_empty(data: &Value, keys: &[&str]) -> String {
    keys.iter()
        .map(|k| clean_str(data, k))
        .find(|s| !s.is_empty())
        .unwrap_or_default()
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
    let sections = data
        .get("websiteSections")
        .or_else(|| data.get("sections"))
        .and_then(Value::as_array);
    let Some(sections) = sections else {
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

fn extract_media_knowledge(data: &Value) -> Vec<String> {
    let mut blocks = Vec::new();
    let Some(mk) = data.get("mediaKnowledge") else {
        return blocks;
    };
    if let Some(insights) = mk.get("insights") {
        let summary = clean_str(insights, "summary");
        if !summary.is_empty() {
            blocks.push(summary);
        }
        if let Some(chapters) = insights.get("chapters").and_then(Value::as_array) {
            let lines: Vec<String> = chapters
                .iter()
                .filter_map(|ch| {
                    let t = clean_str(ch, "title");
                    let s = clean_str(ch, "summary");
                    match (t.is_empty(), s.is_empty()) {
                        (false, false) => Some(format!("- {t}: {s}")),
                        (false, true) => Some(format!("- {t}")),
                        (true, false) => Some(format!("- {s}")),
                        (true, true) => None,
                    }
                })
                .collect();
            if !lines.is_empty() {
                blocks.push(lines.join("\n"));
            }
        }
    }
    if let Some(segments) = mk
        .get("transcript")
        .and_then(|t| t.get("segments"))
        .and_then(Value::as_array)
    {
        let mut transcript = String::new();
        for seg in segments {
            let text = clean_str(seg, "text");
            if text.is_empty() {
                continue;
            }
            if !transcript.is_empty() {
                transcript.push(' ');
            }
            transcript.push_str(&text);
            if transcript.chars().count() >= MAX_TRANSCRIPT_CHARS {
                break;
            }
        }
        if !transcript.is_empty() {
            blocks.push(transcript);
        }
    }
    blocks
}

fn extract_visual_knowledge(data: &Value) -> Option<String> {
    let vk = data.get("visualKnowledge")?;
    let mut parts = Vec::new();
    let desc = clean_str(vk, "description");
    if !desc.is_empty() {
        parts.push(desc);
    }
    let detected = clean_str(vk, "detectedText");
    if !detected.is_empty() {
        parts.push(format!("Detected text:\n{detected}"));
    }
    if let Some(tags) = vk.get("tags").and_then(Value::as_array) {
        let joined: Vec<&str> = tags
            .iter()
            .filter_map(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .collect();
        if !joined.is_empty() {
            parts.push(format!("Visual tags: {}", joined.join(", ")));
        }
    }
    (!parts.is_empty()).then(|| parts.join("\n\n"))
}

fn extract_image_comments(data: &Value) -> String {
    let Some(comments) = data.get("comments").and_then(Value::as_array) else {
        return String::new();
    };
    comments
        .iter()
        .map(|c| clean_str(c, "text"))
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn extract_object_text(data: &Value) -> String {
    let mut parts = Vec::new();
    let summary = clean_str(data, "summary");
    if !summary.is_empty() {
        parts.push(summary);
    }
    let status = clean_str(data, "status");
    if !status.is_empty() {
        parts.push(format!("- status: {status}"));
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
            parts.push(lines.join("\n"));
        }
    }
    parts.join("\n\n")
}

fn extract_code_text(data: &Value) -> String {
    let raw = clean_str(data, "previewText");
    if raw.is_empty() {
        return String::new();
    }
    let lang = clean_str(data, "previewLanguage");
    let snippet: String = raw.chars().take(MAX_CODE_PREVIEW_CHARS).collect();
    format!("```{lang}\n{snippet}\n```")
}

fn extract_file_text(data: &Value) -> String {
    let direct = first_non_empty(data, &["extractedText", "previewText"]);
    if !direct.is_empty() {
        return direct;
    }
    if let Some(entries) = data.get("entries").and_then(Value::as_array) {
        let lines: Vec<String> = entries
            .iter()
            .take(MAX_FOLDER_ENTRIES)
            .filter_map(|e| {
                let path = clean_str(e, "path");
                (!path.is_empty()).then(|| format!("- {path}"))
            })
            .collect();
        if !lines.is_empty() {
            return lines.join("\n");
        }
    }
    String::new()
}

pub(super) fn extract_markdown_or_text(kind: &str, data: &Value) -> String {
    match kind {
        "note" | "text" => first_non_empty(data, &["plainText", "text"]),
        "markdown" => clean_str(data, "text"),
        "object" => extract_object_text(data),
        "image" => extract_image_comments(data),
        "video" | "audio" => extract_media_knowledge(data).join("\n\n"),
        "code" => extract_code_text(data),
        "file" | "folder" | "archive" => extract_file_text(data),
        "website" => {
            let sections = extract_website_sections(data);
            if !sections.is_empty() {
                sections
            } else {
                first_non_empty(data, &["contentPreview", "description"])
            }
        }
        _ => first_non_empty(
            data,
            &[
                "markdown",
                "plainText",
                "text",
                "content",
                "description",
                "summary",
            ],
        ),
    }
}

pub(super) fn is_private_node_kind(kind: &str) -> bool {
    matches!(
        kind,
        "credential" | "file" | "folder" | "archive" | "audio" | "video"
    )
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
    let origin_url = data
        .get("origin")
        .map(|o| clean_str(o, "url"))
        .unwrap_or_default();
    let effective_url = if !url.is_empty() { &url } else { &origin_url };
    let summary = first_non_empty(
        data,
        &["contentPreview", "summary", "excerpt", "description"],
    );

    if url::Url::parse(effective_url).is_ok_and(|parsed| {
        matches!(parsed.scheme(), "http" | "https")
            && parsed.host_str().is_some_and(|host| !host.is_empty())
    }) {
        citations.push(PublishSourceCitation {
            label: title.to_owned(),
            url: Some(effective_url.to_owned()),
            source_node_id: node_id.to_owned(),
            quoted_text: (!summary.is_empty())
                .then(|| truncate_excerpt(&summary, MAX_EXCERPT_CHARS)),
        });
    }

    match kind {
        "website" => {
            let sections = extract_website_sections(data);
            if !sections.is_empty() {
                quotes.push(sections);
            } else if !summary.is_empty() {
                quotes.push(summary);
            }
        }
        "image" => {
            if let Some(vk) = extract_visual_knowledge(data) {
                quotes.push(vk);
            }
            let preview = clean_str(data, "previewText");
            if !preview.is_empty() {
                quotes.push(preview);
            }
        }
        "video" | "audio" => {
            quotes.extend(extract_media_knowledge(data));
            if let Some(vk) = extract_visual_knowledge(data) {
                quotes.push(vk);
            }
            let creator = clean_str(data, "creator");
            if !creator.is_empty() {
                quotes.push(format!("Creator: {creator}"));
            }
            let preview = clean_str(data, "previewText");
            if !preview.is_empty() && quotes.is_empty() {
                quotes.push(preview);
            }
        }
        "code" => {
            let code = extract_code_text(data);
            if !code.is_empty() {
                quotes.push(code);
            }
        }
        "file" | "folder" | "archive" => {
            let file_text = extract_file_text(data);
            if !file_text.is_empty() {
                quotes.push(file_text);
            }
        }
        _ => {}
    }

    let transcript = clean_str(data, "transcriptText");
    if !transcript.is_empty() {
        quotes.push(transcript);
    }
    (quotes, citations)
}
