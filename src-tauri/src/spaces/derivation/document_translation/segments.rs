use std::ops::Range;

use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};

/// Upper character budget per translated Markdown chunk so long PDFs/articles stay responsive,
/// stream granular progress, and never overflow model context windows.
const MAX_SEGMENT_CHARS: usize = 3_600;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ProtectedSegment {
    pub masked: String,
    pub placeholders: Vec<String>,
}

/// Protects non-translatable Markdown syntax (code blocks, inline code, LaTeX math, raw HTML,
/// image & link destinations, wikilink targets, grounded `[Ck]` citations, and timestamps)
/// with deterministic opaque tokens (`⟪KNT_n⟫`) using `pulldown-cmark` AST offsets.
pub(crate) fn protect_markdown_segment(source: &str) -> ProtectedSegment {
    let mut protected_ranges = collect_cmark_protected_ranges(source);
    collect_inline_pattern_ranges(source, &mut protected_ranges);
    let merged = merge_ranges(protected_ranges);
    if merged.is_empty() {
        return ProtectedSegment {
            masked: source.to_owned(),
            placeholders: Vec::new(),
        };
    }

    let mut masked = String::with_capacity(source.len());
    let mut placeholders = Vec::with_capacity(merged.len());
    let mut cursor = 0usize;
    for range in merged {
        if range.start > cursor {
            masked.push_str(&source[cursor..range.start]);
        }
        let token_id = placeholders.len();
        placeholders.push(source[range.clone()].to_owned());
        masked.push_str(&format!("⟪KNT_{token_id}⟫"));
        cursor = range.end;
    }
    if cursor < source.len() {
        masked.push_str(&source[cursor..]);
    }
    ProtectedSegment {
        masked,
        placeholders,
    }
}

/// Restores all `⟪KNT_n⟫` protection tokens verbatim and returns the list of any missing token
/// indices so the engine can retry or flag preservation anomalies instead of silently losing data.
pub(crate) fn restore_protected_segment(
    translated: &str,
    placeholders: &[String],
) -> (String, Vec<usize>) {
    if placeholders.is_empty() {
        return (translated.to_owned(), Vec::new());
    }
    let mut output = translated.to_owned();
    let mut missing = Vec::new();
    for (index, original) in placeholders.iter().enumerate() {
        let token = format!("⟪KNT_{index}⟫");
        if output.contains(&token) {
            output = output.replace(&token, original);
        } else {
            missing.push(index);
        }
    }
    (output, missing)
}

/// Splits long Markdown documents into semantically coherent segments along heading, page, and
/// blank-line boundaries while never splitting inside fenced code blocks or Markdown tables.
pub(crate) fn split_markdown_segments(markdown: &str) -> Vec<String> {
    if markdown.chars().count() <= MAX_SEGMENT_CHARS {
        return vec![markdown.to_owned()];
    }
    let blocks = collect_atomic_blocks(markdown);
    let mut segments = Vec::new();
    let mut current = String::new();
    let mut current_chars = 0usize;

    for block in blocks {
        let block_chars = block.chars().count();
        let is_heading =
            block.trim_start().starts_with('#') || block.trim_start().starts_with("<!-- Page ");
        let exceeds = current_chars > 0 && current_chars + block_chars + 2 > MAX_SEGMENT_CHARS;
        let prefer_break = is_heading && current_chars >= MAX_SEGMENT_CHARS / 2;
        if exceeds || prefer_break {
            segments.push(std::mem::take(&mut current));
            current_chars = 0;
        }
        if !current.is_empty() {
            current.push_str("\n\n");
            current_chars += 2;
        }
        current.push_str(&block);
        current_chars += block_chars;
    }
    if !current.is_empty() {
        segments.push(current);
    }
    if segments.is_empty() {
        vec![markdown.to_owned()]
    } else {
        segments
    }
}

/// Lightweight script-based source language detector for user display and mixed-language hints.
pub(crate) fn detect_source_language(text: &str) -> Option<&'static str> {
    let mut han = 0usize;
    let mut kana = 0usize;
    let mut hangul = 0usize;
    let mut cyrillic = 0usize;
    let mut arabic = 0usize;
    let mut latin = 0usize;

    for ch in text.chars().take(6_000) {
        match ch as u32 {
            0x3040..=0x30FF | 0x31F0..=0x31FF => kana += 1,
            0xAC00..=0xD7AF | 0x1100..=0x11FF => hangul += 1,
            0x4E00..=0x9FFF | 0x3400..=0x4DBF => han += 1,
            0x0400..=0x04FF => cyrillic += 1,
            0x0600..=0x06FF => arabic += 1,
            0x0041..=0x005A | 0x0061..=0x007A => latin += 1,
            _ => {}
        }
    }

    if kana >= 4 {
        return Some("ja");
    }
    if hangul >= 4 {
        return Some("ko");
    }
    if han >= 6 && han * 3 >= latin {
        return Some("zh-CN");
    }
    if cyrillic >= 8 && cyrillic >= latin {
        return Some("ru");
    }
    if arabic >= 8 && arabic >= latin {
        return Some("ar");
    }
    if latin >= 12 {
        return Some("en");
    }
    None
}

fn collect_cmark_protected_ranges(source: &str) -> Vec<Range<usize>> {
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_MATH;
    let mut ranges = Vec::new();
    let mut code_block_start: Option<usize> = None;

    for (event, range) in Parser::new_ext(source, options).into_offset_iter() {
        match event {
            Event::Start(Tag::CodeBlock(_)) => code_block_start = Some(range.start),
            Event::End(TagEnd::CodeBlock) => {
                if let Some(start) = code_block_start.take() {
                    ranges.push(start..range.end);
                }
            }
            Event::Code(_)
            | Event::InlineMath(_)
            | Event::DisplayMath(_)
            | Event::Html(_)
            | Event::InlineHtml(_)
            | Event::FootnoteReference(_)
                if code_block_start.is_none() =>
            {
                ranges.push(range);
            }
            Event::End(TagEnd::Link | TagEnd::Image) if code_block_start.is_none() => {
                if let Some(dest) = find_inline_link_destination(source, range) {
                    ranges.push(dest);
                }
            }
            _ => {}
        }
    }
    ranges
}

/// For `[label](dest)` or `![alt](dest)`, protects the `(dest)` tail verbatim while keeping
/// `label`/`alt` translatable.
fn find_inline_link_destination(source: &str, range: Range<usize>) -> Option<Range<usize>> {
    let slice = source.get(range.clone())?;
    let split = slice.rfind("](")?;
    let start = range.start + split + 1;
    (start < range.end).then_some(start..range.end)
}

/// Protects Knovum-specific inline anchors that `pulldown-cmark` leaves as plain text:
/// grounded citations (`[C1]`), wikilinks (`[[Target]]` / `[[Target|Alias]]`), and bare URLs.
fn collect_inline_pattern_ranges(source: &str, out: &mut Vec<Range<usize>>) {
    let bytes = source.as_bytes();
    let mut idx = 0usize;
    while idx < bytes.len() {
        if bytes[idx] == b'[' {
            if let Some(end) = match_wikilink(source, idx) {
                out.push(idx..end);
                idx = end;
                continue;
            }
            if let Some(end) = match_citation_marker(bytes, idx) {
                out.push(idx..end);
                idx = end;
                continue;
            }
        }
        if let Some(end) = match_bare_url(source, idx) {
            out.push(idx..end);
            idx = end;
            continue;
        }
        idx += 1;
    }
}

fn match_wikilink(source: &str, start: usize) -> Option<usize> {
    if !source[start..].starts_with("[[") {
        return None;
    }
    let close = source[start + 2..].find("]]")?;
    let body = &source[start + 2..start + 2 + close];
    if body.is_empty() || body.contains('\n') {
        return None;
    }
    Some(start + 2 + close + 2)
}

fn match_citation_marker(bytes: &[u8], start: usize) -> Option<usize> {
    if bytes.get(start) != Some(&b'[') {
        return None;
    }
    let mut pos = start + 1;
    let mut count = 0usize;
    loop {
        while pos < bytes.len() && bytes[pos] == b' ' {
            pos += 1;
        }
        if bytes.get(pos) != Some(&b'C') {
            return None;
        }
        pos += 1;
        let digits_start = pos;
        while pos < bytes.len() && bytes[pos].is_ascii_digit() {
            pos += 1;
        }
        if pos == digits_start {
            return None;
        }
        count += 1;
        while pos < bytes.len() && bytes[pos] == b' ' {
            pos += 1;
        }
        match bytes.get(pos) {
            Some(&b',') => pos += 1,
            Some(&b']') if count > 0 => return Some(pos + 1),
            _ => return None,
        }
    }
}

fn match_bare_url(source: &str, start: usize) -> Option<usize> {
    let rest = &source[start..];
    if !(rest.starts_with("https://")
        || rest.starts_with("http://")
        || rest.starts_with("knovum-node://"))
    {
        return None;
    }
    let mut end = start;
    for (offset, ch) in rest.char_indices() {
        if ch.is_whitespace() || matches!(ch, ')' | ']' | '>' | '"' | '\'') {
            break;
        }
        end = start + offset + ch.len_utf8();
    }
    (end > start + 8).then_some(end)
}

fn merge_ranges(mut ranges: Vec<Range<usize>>) -> Vec<Range<usize>> {
    ranges.retain(|range| range.start < range.end);
    ranges.sort_by_key(|range| (range.start, range.end));
    let mut merged: Vec<Range<usize>> = Vec::with_capacity(ranges.len());
    for range in ranges {
        if let Some(last) = merged.last_mut() {
            if range.start <= last.end {
                last.end = last.end.max(range.end);
                continue;
            }
        }
        merged.push(range);
    }
    merged
}

fn collect_atomic_blocks(markdown: &str) -> Vec<String> {
    let mut blocks = Vec::new();
    let mut current = Vec::new();
    let mut in_fence = false;

    for line in markdown.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            current.push(line);
            continue;
        }
        if !in_fence && trimmed.is_empty() {
            if !current.is_empty() {
                blocks.push(current.join("\n"));
                current.clear();
            }
            continue;
        }
        current.push(line);
    }
    if !current.is_empty() {
        blocks.push(current.join("\n"));
    }
    blocks
}
