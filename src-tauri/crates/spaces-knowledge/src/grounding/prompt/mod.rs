mod markers;
mod markers_scan;

#[cfg(test)]
mod tests;

use std::fmt::Write;

use serde_json::Value;

pub use markers::{
    collect_citation_ordinals, finalize_citations, retain_valid_citations,
    rewrite_citation_markers_with, strip_citation_markers,
};

pub fn select_sources(candidates: Vec<Value>) -> Result<Vec<Value>, String> {
    for source in &candidates {
        source
            .get("text")
            .and_then(Value::as_str)
            .ok_or_else(|| "Knowledge source text is unavailable".to_owned())?;
    }
    Ok(candidates)
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SourcePromptScope {
    SingleSpace,
    MultiSpace,
}

pub fn format_sources(sources: &[Value], scope: SourcePromptScope) -> Result<String, String> {
    sources
        .iter()
        .enumerate()
        .map(|(index, source)| format_source(index + 1, source, scope))
        .collect::<Result<Vec<_>, String>>()
        .map(|items| items.join("\n\n"))
}

fn format_source(index: usize, source: &Value, scope: SourcePromptScope) -> Result<String, String> {
    let text = source
        .get("text")
        .and_then(Value::as_str)
        .ok_or_else(|| "Knowledge source text is unavailable".to_owned())?;
    let title = non_empty_str(source, "nodeTitle").unwrap_or("Untitled");
    let mut attrs = String::with_capacity(96);
    let _ = write!(attrs, "cite=\"C{index}\" title=\"");
    push_xml_attr(&mut attrs, title);
    attrs.push('"');
    if matches!(scope, SourcePromptScope::MultiSpace) {
        if let Some(space) = non_empty_str(source, "spaceTitle") {
            append_xml_attr(&mut attrs, "space", space);
        }
    }
    if let Some(node_kind) = non_empty_str(source, "nodeKind") {
        append_xml_attr(&mut attrs, "type", node_kind);
    }
    let chunk_kind = non_empty_str(source, "chunkKind");
    if let Some(kind) = chunk_kind {
        append_xml_attr(&mut attrs, "kind", kind);
    }
    if let Some(role) = source
        .get("metadata")
        .and_then(|value| non_empty_str(value, "role"))
        .filter(|value| *value != "original" && chunk_kind != Some(*value))
    {
        append_xml_attr(&mut attrs, "role", role);
    }
    if let Some(location) = source.get("locator").and_then(format_location) {
        append_xml_attr(&mut attrs, "location", &location);
    }
    Ok(format!("<source {attrs}>\n{text}\n</source>"))
}

/// Formats a chunk locator's human-readable position (timestamp range, page, slide, section, etc.).
pub fn format_location(locator: &Value) -> Option<String> {
    let location = locator.get("location")?;
    match location.get("kind").and_then(Value::as_str)? {
        "media" => {
            let start = location.get("startMs").and_then(Value::as_u64)?;
            let end = location.get("endMs").and_then(Value::as_u64);
            Some(match end {
                Some(end_ms) if end_ms > start => {
                    format!(
                        "{}-{}",
                        format_timestamp_ms(start),
                        format_timestamp_ms(end_ms)
                    )
                }
                _ => format_timestamp_ms(start),
            })
        }
        "pdf" => location
            .get("page")
            .and_then(Value::as_u64)
            .map(|page| format!("p.{page}")),
        "slides" => location
            .get("slide")
            .and_then(Value::as_u64)
            .map(|slide| format!("Slide {slide}")),
        "sheet" => {
            let sheet = non_empty_str(location, "sheet")?;
            match non_empty_str(location, "range") {
                Some(range) => Some(format!("{sheet} · {range}")),
                None => Some(sheet.to_owned()),
            }
        }
        "word" => {
            let headings = location
                .get("headingPath")
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .filter(|value| !value.trim().is_empty())
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            if !headings.is_empty() {
                Some(headings.join(" / "))
            } else {
                location
                    .get("section")
                    .and_then(Value::as_u64)
                    .map(|section| format!("§{}", section + 1))
            }
        }
        "markdown" => non_empty_str(location, "heading").map(str::to_owned),
        "website" => non_empty_str(location, "section").map(str::to_owned),
        "code" => {
            let start = location.get("lineStart").and_then(Value::as_u64)?;
            let end = location
                .get("lineEnd")
                .and_then(Value::as_u64)
                .unwrap_or(start);
            let lines = if end > start {
                format!("L{start}-L{end}")
            } else {
                format!("L{start}")
            };
            match non_empty_str(location, "path") {
                Some(path) => Some(format!("{path}:{lines}")),
                None => Some(lines),
            }
        }
        _ => None,
    }
}

fn append_xml_attr(attrs: &mut String, name: &str, value: &str) {
    attrs.push(' ');
    attrs.push_str(name);
    attrs.push_str("=\"");
    push_xml_attr(attrs, value);
    attrs.push('"');
}

fn push_xml_attr(buffer: &mut String, value: &str) {
    for ch in value.chars() {
        match ch {
            '&' => buffer.push_str("&amp;"),
            '"' => buffer.push_str("&quot;"),
            '<' => buffer.push_str("&lt;"),
            '>' => buffer.push_str("&gt;"),
            '\n' | '\r' => buffer.push(' '),
            _ => buffer.push(ch),
        }
    }
}

fn format_timestamp_ms(ms: u64) -> String {
    let total_seconds = ms / 1_000;
    let hours = total_seconds / 3_600;
    let minutes = (total_seconds % 3_600) / 60;
    let seconds = total_seconds % 60;
    if hours > 0 {
        format!("{hours}:{minutes:02}:{seconds:02}")
    } else {
        format!("{minutes:02}:{seconds:02}")
    }
}

fn non_empty_str<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
}
