use serde_json::Value;

use crate::foundation::markdown_syntax::{
    is_closing_fence, parse_opening_fence, parse_wikilink_at, strip_wikilinks_on_line,
};

pub(crate) const MAX_WIKILINKS_PER_NODE: usize = 500;
const MAX_SNIPPET_CHARS: usize = 180;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ExtractedWikiLink {
    pub target_node_id: Option<String>,
    pub target_title: String,
    pub alias: Option<String>,
    pub context_snippet: String,
}

pub(crate) fn normalize_title(raw: &str) -> String {
    raw.trim().to_lowercase()
}

pub(crate) fn is_wikilink_source_kind(kind: &str) -> bool {
    matches!(kind, "markdown" | "note")
}

pub(crate) fn extract_from_payload(kind: &str, data: &Value) -> Vec<ExtractedWikiLink> {
    if !is_wikilink_source_kind(kind) {
        return Vec::new();
    }
    if let Some(tiptap) = data.get("tiptapContent").filter(|v| v.is_object()) {
        let mut out = Vec::new();
        walk_tiptap_blocks(tiptap, &mut out);
        return out;
    }
    if kind == "markdown" {
        if let Some(text) = data.get("text").and_then(Value::as_str) {
            return extract_from_markdown(text);
        }
    }
    Vec::new()
}

fn walk_tiptap_blocks(node: &Value, out: &mut Vec<ExtractedWikiLink>) {
    if out.len() >= MAX_WIKILINKS_PER_NODE {
        return;
    }
    let kind = node.get("type").and_then(Value::as_str).unwrap_or_default();
    if kind == "codeBlock" {
        return;
    }
    let Some(children) = node.get("content").and_then(Value::as_array) else {
        return;
    };
    if is_text_block(kind) {
        let block_text = collect_inline_text(node);
        let snippet = normalize_snippet(&block_text);
        collect_tiptap_inlines(children, &snippet, out);
        return;
    }
    for child in children {
        walk_tiptap_blocks(child, out);
        if out.len() >= MAX_WIKILINKS_PER_NODE {
            break;
        }
    }
}

fn collect_tiptap_inlines(nodes: &[Value], block_snippet: &str, out: &mut Vec<ExtractedWikiLink>) {
    for child in nodes {
        if out.len() >= MAX_WIKILINKS_PER_NODE {
            return;
        }
        let kind = child
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or_default();
        if kind == "codeBlock" || has_code_mark(child) {
            continue;
        }
        if kind == "wikiLink" {
            if let Some(link) = parse_tiptap_wikilink(child, block_snippet) {
                out.push(link);
            }
            continue;
        }
        if kind == "text" {
            if let Some(link) = parse_tiptap_node_link_mark(child, block_snippet) {
                out.push(link);
            }
            continue;
        }
        if let Some(nested) = child.get("content").and_then(Value::as_array) {
            collect_tiptap_inlines(nested, block_snippet, out);
        }
    }
}

fn parse_tiptap_wikilink(node: &Value, snippet: &str) -> Option<ExtractedWikiLink> {
    let attrs = node.get("attrs")?.as_object()?;
    let target_title = attrs
        .get("targetTitle")
        .and_then(Value::as_str)?
        .trim()
        .to_owned();
    if target_title.is_empty() {
        return None;
    }
    let target_node_id = attrs
        .get("targetNodeId")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    let alias = attrs
        .get("alias")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    Some(ExtractedWikiLink {
        target_node_id,
        target_title,
        alias,
        context_snippet: snippet.to_owned(),
    })
}

fn parse_tiptap_node_link_mark(node: &Value, snippet: &str) -> Option<ExtractedWikiLink> {
    const SCHEME: &str = "knovum-node://";
    let marks = node.get("marks")?.as_array()?;
    let href = marks.iter().find_map(|mark| {
        if mark.get("type").and_then(Value::as_str) != Some("link") {
            return None;
        }
        mark.get("attrs")
            .and_then(|attrs| attrs.get("href"))
            .and_then(Value::as_str)
    })?;
    let trimmed = href.trim();
    if trimmed.len() <= SCHEME.len() || !trimmed[..SCHEME.len()].eq_ignore_ascii_case(SCHEME) {
        return None;
    }
    let node_id = trimmed[SCHEME.len()..].trim();
    if node_id.is_empty() || node_id.contains(char::is_whitespace) {
        return None;
    }
    let label = node
        .get("text")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default();
    let alias = (!label.is_empty()).then(|| label.to_owned());
    let target_title = if label.is_empty() {
        node_id.to_owned()
    } else {
        label.to_owned()
    };
    Some(ExtractedWikiLink {
        target_node_id: Some(node_id.to_owned()),
        target_title,
        alias,
        context_snippet: snippet.to_owned(),
    })
}

fn collect_inline_text(node: &Value) -> String {
    let kind = node.get("type").and_then(Value::as_str).unwrap_or_default();
    if kind == "codeBlock" {
        return String::new();
    }
    if kind == "hardBreak" {
        return " ".to_owned();
    }
    if kind == "wikiLink" {
        if let Some(attrs) = node.get("attrs").and_then(Value::as_object) {
            let alias = attrs
                .get("alias")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|v| !v.is_empty());
            let title = attrs
                .get("targetTitle")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or_default();
            return alias.unwrap_or(title).to_owned();
        }
        return String::new();
    }
    if let Some(text) = node.get("text").and_then(Value::as_str) {
        return text.to_owned();
    }
    node.get("content")
        .and_then(Value::as_array)
        .map(|children| children.iter().map(collect_inline_text).collect())
        .unwrap_or_default()
}

fn is_text_block(kind: &str) -> bool {
    matches!(kind, "paragraph" | "heading")
}

fn has_code_mark(node: &Value) -> bool {
    node.get("marks")
        .and_then(Value::as_array)
        .is_some_and(|marks| {
            marks
                .iter()
                .any(|mark| mark.get("type").and_then(Value::as_str) == Some("code"))
        })
}

pub(crate) fn extract_from_markdown(markdown: &str) -> Vec<ExtractedWikiLink> {
    let mut out = Vec::new();
    let mut fence: Option<(char, usize)> = None;
    for raw_line in markdown.split('\n') {
        if out.len() >= MAX_WIKILINKS_PER_NODE {
            break;
        }
        let line = raw_line.strip_suffix('\r').unwrap_or(raw_line);
        let trimmed = line.trim();
        if let Some((fc, flen)) = fence {
            if is_closing_fence(trimmed, fc, flen) {
                fence = None;
            }
            continue;
        }
        if let Some(opened) = parse_opening_fence(line) {
            fence = Some(opened);
            continue;
        }
        if !line.contains("[[") && !line.to_ascii_lowercase().contains("knovum-node://") {
            continue;
        }
        let plain_line = strip_knovum_node_links_on_line(&strip_wikilinks_on_line(line));
        let snippet = normalize_snippet(&plain_line);
        for (target_node_id, target_title, alias) in scan_line_links(line) {
            if out.len() >= MAX_WIKILINKS_PER_NODE {
                break;
            }
            out.push(ExtractedWikiLink {
                target_node_id,
                target_title,
                alias,
                context_snippet: snippet.clone(),
            });
        }
    }
    out
}

fn scan_line_links(line: &str) -> Vec<(Option<String>, String, Option<String>)> {
    let bytes = line.as_bytes();
    let mut found = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'`' {
            let tick_len = count_byte(bytes, i, b'`');
            if let Some(close) = find_closing_ticks(bytes, i + tick_len, tick_len) {
                i = close + tick_len;
                continue;
            }
            i += tick_len;
            continue;
        }
        if bytes[i] == b'[' && i + 1 < bytes.len() && bytes[i + 1] == b'[' {
            if let Some((end, target, alias)) = parse_wikilink_at(line, i) {
                found.push((None, target, alias));
                i = end;
                continue;
            }
        }
        if bytes[i] == b'[' && (i == 0 || bytes[i - 1] != b'!') {
            if let Some((end, node_id, label)) = parse_knovum_node_link_at(line, i) {
                let alias = (!label.is_empty()).then_some(label.clone());
                let title = if label.is_empty() {
                    node_id.clone()
                } else {
                    label
                };
                found.push((Some(node_id), title, alias));
                i = end;
                continue;
            }
        }
        i += 1;
    }
    found
}

fn parse_knovum_node_link_at(line: &str, start: usize) -> Option<(usize, String, String)> {
    const PREFIX: &str = "](knovum-node://";
    let rest = &line[start + 1..];
    let sep = rest.find("](")?;
    if rest[..sep].contains(['[', ']', '\r', '\n']) {
        return None;
    }
    let after_sep = &rest[sep..];
    if after_sep.len() <= PREFIX.len() || !after_sep[..PREFIX.len()].eq_ignore_ascii_case(PREFIX) {
        return None;
    }
    let id_rest = &after_sep[PREFIX.len()..];
    let close = id_rest.find(')')?;
    let node_id = id_rest[..close].trim();
    if node_id.is_empty() || node_id.contains(char::is_whitespace) {
        return None;
    }
    let label = rest[..sep].trim().to_owned();
    let end = start + 1 + sep + PREFIX.len() + close + 1;
    Some((end, node_id.to_owned(), label))
}

fn strip_knovum_node_links_on_line(line: &str) -> String {
    if !line.to_ascii_lowercase().contains("knovum-node://") {
        return line.to_owned();
    }
    let bytes = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'[' && (i == 0 || bytes[i - 1] != b'!') {
            if let Some((end, node_id, label)) = parse_knovum_node_link_at(line, i) {
                out.push_str(if label.is_empty() { &node_id } else { &label });
                i = end;
                continue;
            }
        }
        let ch = line[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn normalize_snippet(raw: &str) -> String {
    let collapsed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.chars().count() <= MAX_SNIPPET_CHARS {
        return collapsed;
    }
    let mut truncated: String = collapsed.chars().take(MAX_SNIPPET_CHARS - 1).collect();
    truncated.push('…');
    truncated
}

fn count_byte(bytes: &[u8], start: usize, target: u8) -> usize {
    bytes[start..].iter().take_while(|&&b| b == target).count()
}

fn find_closing_ticks(bytes: &[u8], mut i: usize, tick_len: usize) -> Option<usize> {
    while i < bytes.len() {
        if bytes[i] == b'`' {
            let run = count_byte(bytes, i, b'`');
            if run == tick_len {
                return Some(i);
            }
            i += run;
            continue;
        }
        i += 1;
    }
    None
}
