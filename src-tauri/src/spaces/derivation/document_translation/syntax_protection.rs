use std::ops::Range;

use pulldown_cmark::{CodeBlockKind, Event, Options, Parser, Tag, TagEnd};

const TOKEN_PREFIX: &str = "⟪KNT_";
const TOKEN_SUFFIX: &str = "⟫";

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ProtectedSegment {
    pub masked: String,
    pub placeholders: Vec<String>,
}

/// Protects non-translatable Markdown syntax (programming code blocks, technical inline code,
/// LaTeX math, raw HTML, image & link destinations, wikilink targets, grounded `[Ck]` citations,
/// and bare URLs) with deterministic opaque tokens (`⟪KNT_n⟫`) using `pulldown-cmark` AST offsets.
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
        masked.push_str(&format!("{TOKEN_PREFIX}{token_id}{TOKEN_SUFFIX}"));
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

/// Restores all `⟪KNT_n⟫` protection tokens in a single O(N) pass without re-scanning substituted
/// content, returning any missing token indices so the engine can retry or fall back safely.
pub(crate) fn restore_protected_segment(
    translated: &str,
    placeholders: &[String],
) -> (String, Vec<usize>) {
    if placeholders.is_empty() {
        return (translated.to_owned(), Vec::new());
    }
    let mut seen = vec![false; placeholders.len()];
    let mut output = String::with_capacity(translated.len());
    let mut cursor = 0usize;

    while let Some(rel_start) = translated[cursor..].find(TOKEN_PREFIX) {
        let token_start = cursor + rel_start;
        let digits_start = token_start + TOKEN_PREFIX.len();
        let Some(rel_end) = translated[digits_start..].find(TOKEN_SUFFIX) else {
            break;
        };
        let digits_end = digits_start + rel_end;
        let token_end = digits_end + TOKEN_SUFFIX.len();
        let parsed = translated[digits_start..digits_end]
            .parse::<usize>()
            .ok()
            .filter(|&index| index < placeholders.len());

        if let Some(index) = parsed {
            output.push_str(&translated[cursor..token_start]);
            output.push_str(&placeholders[index]);
            seen[index] = true;
            cursor = token_end;
        } else {
            output.push_str(&translated[cursor..digits_start]);
            cursor = digits_start;
        }
    }
    output.push_str(&translated[cursor..]);

    let missing = seen
        .into_iter()
        .enumerate()
        .filter_map(|(index, was_seen)| (!was_seen).then_some(index))
        .collect();
    (output, missing)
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
            Event::Start(Tag::CodeBlock(kind)) => {
                if !is_translatable_code_block(&kind) {
                    code_block_start = Some(range.start);
                }
            }
            Event::End(TagEnd::CodeBlock) => {
                if let Some(start) = code_block_start.take() {
                    ranges.push(start..range.end);
                }
            }
            Event::Code(text) if code_block_start.is_none() => {
                if !is_natural_language_badge_code(&text) {
                    ranges.push(range);
                }
            }
            Event::InlineMath(_)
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

/// Diagrams (`mermaid`) and prose/template fences (`markdown`, `md`, `text`) carry human-readable
/// labels and document templates that should be translated rather than masked as opaque code.
fn is_translatable_code_block(kind: &CodeBlockKind<'_>) -> bool {
    let CodeBlockKind::Fenced(info) = kind else {
        return false;
    };
    let lang = info
        .split(|ch: char| ch.is_whitespace() || ch == ',' || ch == '{')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    matches!(
        lang.as_str(),
        "mermaid" | "markdown" | "md" | "text" | "txt" | "plaintext"
    )
}

/// Inline backticks are frequently used for natural-language status badges (e.g. `` `已完成` ``).
/// Leave non-ASCII label spans without code punctuation translatable while still protecting code
/// snippets, commands, paths, and identifiers verbatim.
fn is_natural_language_badge_code(text: &str) -> bool {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return false;
    }
    let has_non_ascii_letter = trimmed
        .chars()
        .any(|ch| !ch.is_ascii() && ch.is_alphabetic());
    if !has_non_ascii_letter {
        return false;
    }
    !trimmed.chars().any(|ch| {
        matches!(
            ch,
            '(' | ')'
                | '['
                | ']'
                | '{'
                | '}'
                | '<'
                | '>'
                | '='
                | '/'
                | '\\'
                | ';'
                | '$'
                | '@'
                | '#'
                | '_'
                | '`'
                | '"'
                | '\''
                | '|'
                | '&'
                | '*'
                | '+'
        )
    })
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
        match bytes[idx] {
            b'[' => {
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
            b'h' | b'k' => {
                if let Some(end) = match_bare_url(source, idx) {
                    out.push(idx..end);
                    idx = end;
                    continue;
                }
            }
            _ => {}
        }
        idx += 1;
    }
}

fn match_wikilink(source: &str, start: usize) -> Option<usize> {
    let rest = source.get(start..)?.strip_prefix("[[")?;
    let close = rest.find("]]")?;
    let body = rest.get(..close)?;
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
    let rest = source.get(start..)?;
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
