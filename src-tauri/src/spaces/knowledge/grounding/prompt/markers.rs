use std::collections::HashMap;
use std::fmt::Write;

use serde_json::Value;

/// Strips internal `[Cn]` citation anchors outside fenced code blocks and inline code spans,
/// cleaning up horizontal whitespace around removed markers so prose reads without markers.
pub(crate) fn strip_citation_markers(text: &str) -> String {
    rewrite_citation_markers_with(text, |_| false).0
}

/// Retains only `[Cn]` markers whose indices exist in `stored_citations` (skipping code spans and
/// fenced blocks), preserving each surviving marker's original index so it stays aligned with
/// `stored_citations`. Workspace document renderers parse those markers directly into typed
/// `Inline::Citation` pills without appending a `Sources` appendix.
pub(crate) fn retain_valid_citations(text: &str, stored_citations: &Value) -> (String, bool) {
    let valid_indices: std::collections::HashSet<usize> = stored_citations
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            let index = item
                .get("index")
                .and_then(Value::as_u64)
                .and_then(|value| usize::try_from(value).ok())?;
            (index > 0).then_some(index)
        })
        .collect();
    if valid_indices.is_empty() {
        return (strip_citation_markers(text), false);
    }
    let mut remap = HashMap::new();
    let mut ordered = Vec::new();
    let rewritten = rewrite_citation_markers(
        text,
        &|original| valid_indices.contains(&original),
        RenumberMode::Preserve,
        &mut remap,
        &mut ordered,
    );
    if ordered.is_empty() {
        (strip_citation_markers(text), false)
    } else {
        (rewritten, true)
    }
}

/// Collects distinct positive `[Cn]` (including grouped `[C1, C2]`) ordinals in order of first
/// appearance, skipping fenced code blocks and inline backtick code spans.
pub(crate) fn collect_citation_ordinals(input: &str) -> Vec<i64> {
    let mut ordinals = Vec::new();
    visit_non_code_lines(input, |line| {
        scan_line_brackets(line, |indices| {
            for index in indices {
                if let Ok(ordinal) = i64::try_from(index) {
                    if ordinal > 0 && !ordinals.contains(&ordinal) {
                        ordinals.push(ordinal);
                    }
                }
            }
        });
    });
    ordinals
}

/// Rewrites `[Cn]` markers outside fenced code blocks and inline code spans to compact sequential
/// `[C1]..[Ck]` in order of first appearance for every ordinal accepted by `is_valid`, dropping
/// rejected markers cleanly and returning `(rewritten, ordered_pairs)` of `(compact, original)`.
pub(crate) fn rewrite_citation_markers_with<F>(
    input: &str,
    is_valid: F,
) -> (String, Vec<(usize, usize)>)
where
    F: Fn(usize) -> bool,
{
    let mut remap = HashMap::new();
    let mut ordered = Vec::new();
    let rewritten = rewrite_citation_markers(
        input,
        &is_valid,
        RenumberMode::Compact,
        &mut remap,
        &mut ordered,
    );
    (rewritten, ordered)
}

/// Rewrites `[Cn]` markers in `answer` to compact sequential `[C1]..[Ck]` in order of first
/// appearance, drops out-of-range markers outside code spans/fences, and builds the matching
/// Grounded citation records.
pub(crate) fn finalize_citations(
    answer: &str,
    sources: &[Value],
    current_space_id: &str,
) -> Result<(String, Value), String> {
    let (rewritten, ordered_sources) =
        rewrite_citation_markers_with(answer, |original| original > 0 && original <= sources.len());
    let mut citations = Vec::with_capacity(ordered_sources.len());
    for (compact_index, original_index) in ordered_sources {
        let Some(source) = original_index
            .checked_sub(1)
            .and_then(|position| sources.get(position))
        else {
            continue;
        };
        let external = source
            .get("spaceId")
            .and_then(Value::as_str)
            .is_some_and(|space_id| space_id != current_space_id);
        let mut citation = serde_json::json!({
            "index": compact_index,
            "state": if external { "detached" } else { "current" },
            "nodeTitle": source["nodeTitle"],
            "sourceRevision": source["sourceRevision"],
            "locator": source["locator"],
            "quote": source["text"].as_str().unwrap_or(""),
        });
        let object = citation
            .as_object_mut()
            .ok_or_else(|| "Failed to format citation object".to_owned())?;
        if external {
            if let Some(title) = source.get("spaceTitle") {
                object.insert("sourceSpaceTitle".to_owned(), title.clone());
            }
        } else {
            object.insert("chunkId".to_owned(), source["chunkId"].clone());
            object.insert("nodeId".to_owned(), source["nodeId"].clone());
        }
        citations.push(citation);
    }
    Ok((rewritten, Value::Array(citations)))
}

fn visit_non_code_lines<F>(input: &str, mut on_line: F)
where
    F: FnMut(&str),
{
    let mut in_fence: Option<(char, usize)> = None;
    for segment in input.split_inclusive('\n') {
        let trimmed = segment.trim_start();
        if let Some((fence_char, fence_len)) = in_fence {
            if is_closing_fence(trimmed, fence_char, fence_len) {
                in_fence = None;
            }
            continue;
        }
        if let Some(fence) = opening_fence(trimmed) {
            in_fence = Some(fence);
            continue;
        }
        on_line(segment);
    }
}

fn scan_line_brackets<F>(line: &str, mut on_indices: F)
where
    F: FnMut(Vec<usize>),
{
    let bytes = line.as_bytes();
    let mut cursor = 0;
    while cursor < bytes.len() {
        if bytes[cursor] == b'`' {
            let ticks = count_byte(bytes, cursor, b'`');
            let rest = &line[cursor + ticks..];
            cursor += match find_closing_backticks(rest, ticks) {
                Some(close_offset) => ticks + close_offset + ticks,
                None => ticks,
            };
            continue;
        }
        if bytes[cursor] == b'[' {
            if let Some((consumed, indices)) = parse_citation_bracket(&line[cursor..]) {
                on_indices(indices);
                cursor += consumed;
                continue;
            }
        }
        cursor += line[cursor..].chars().next().unwrap().len_utf8();
    }
}

#[derive(Clone, Copy)]
enum RenumberMode {
    Compact,
    Preserve,
}

fn rewrite_citation_markers<F>(
    input: &str,
    is_valid: &F,
    mode: RenumberMode,
    remap: &mut HashMap<usize, usize>,
    ordered: &mut Vec<(usize, usize)>,
) -> String
where
    F: Fn(usize) -> bool,
{
    let mut output = String::with_capacity(input.len());
    let mut in_fence: Option<(char, usize)> = None;
    for segment in input.split_inclusive('\n') {
        let trimmed = segment.trim_start();
        if let Some((fence_char, fence_len)) = in_fence {
            output.push_str(segment);
            if is_closing_fence(trimmed, fence_char, fence_len) {
                in_fence = None;
            }
            continue;
        }
        if let Some(fence) = opening_fence(trimmed) {
            in_fence = Some(fence);
            output.push_str(segment);
            continue;
        }
        rewrite_line(segment, is_valid, mode, remap, ordered, &mut output);
    }
    output
}

fn rewrite_line<F>(
    line: &str,
    is_valid: &F,
    mode: RenumberMode,
    remap: &mut HashMap<usize, usize>,
    ordered: &mut Vec<(usize, usize)>,
    output: &mut String,
) where
    F: Fn(usize) -> bool,
{
    let bytes = line.as_bytes();
    let mut cursor = 0;
    let mut last_emitted: Option<usize> = None;
    let mut seen_in_group: Vec<usize> = Vec::new();
    while cursor < bytes.len() {
        if bytes[cursor] == b'`' {
            last_emitted = None;
            let ticks = count_byte(bytes, cursor, b'`');
            let rest = &line[cursor + ticks..];
            if let Some(close_offset) = find_closing_backticks(rest, ticks) {
                let end = cursor + ticks + close_offset + ticks;
                output.push_str(&line[cursor..end]);
                cursor = end;
            } else {
                output.push_str(&line[cursor..cursor + ticks]);
                cursor += ticks;
            }
            continue;
        }
        if bytes[cursor] == b'[' {
            if let Some((consumed, indices)) = parse_citation_bracket(&line[cursor..]) {
                let mut emitted_any = false;
                seen_in_group.clear();
                for original in indices {
                    if original == 0 || !is_valid(original) {
                        continue;
                    }
                    let emitted = *remap.entry(original).or_insert_with(|| {
                        let target = match mode {
                            RenumberMode::Compact => ordered.len() + 1,
                            RenumberMode::Preserve => original,
                        };
                        ordered.push((target, original));
                        target
                    });
                    if last_emitted == Some(emitted) || seen_in_group.contains(&emitted) {
                        emitted_any = true;
                        continue;
                    }
                    seen_in_group.push(emitted);
                    let _ = write!(output, "[C{emitted}]");
                    last_emitted = Some(emitted);
                    emitted_any = true;
                }
                if !emitted_any && should_trim_space_before(&line[cursor + consumed..]) {
                    trim_trailing_spaces(output);
                }
                cursor += consumed;
                continue;
            }
        }
        let ch = line[cursor..].chars().next().unwrap();
        output.push(ch);
        if !ch.is_ascii_whitespace() {
            last_emitted = None;
        }
        cursor += ch.len_utf8();
    }
}

/// Parses `[C5]` or comma-grouped `[C5, C12]` at the start of `slice`, returning `(bytes_consumed, indices)`.
fn parse_citation_bracket(slice: &str) -> Option<(usize, Vec<usize>)> {
    if slice.as_bytes().first() != Some(&b'[') {
        return None;
    }
    let close = slice.find(']')?;
    let inner = &slice[1..close];
    if inner.is_empty() {
        return None;
    }
    let mut indices = Vec::new();
    for part in inner.split(',') {
        let digits = part.trim().strip_prefix('C')?;
        if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
            return None;
        }
        indices.push(digits.parse::<usize>().ok()?);
    }
    (!indices.is_empty()).then_some((close + 1, indices))
}

fn opening_fence(trimmed: &str) -> Option<(char, usize)> {
    let first = trimmed.chars().next()?;
    if first != '`' && first != '~' {
        return None;
    }
    let len = trimmed.chars().take_while(|&ch| ch == first).count();
    (len >= 3).then_some((first, len))
}

fn is_closing_fence(trimmed: &str, fence_char: char, min_len: usize) -> bool {
    let len = trimmed.chars().take_while(|&ch| ch == fence_char).count();
    len >= min_len && trimmed[len * fence_char.len_utf8()..].trim().is_empty()
}

fn count_byte(bytes: &[u8], start: usize, target: u8) -> usize {
    bytes[start..]
        .iter()
        .take_while(|&&byte| byte == target)
        .count()
}

fn find_closing_backticks(rest: &str, ticks: usize) -> Option<usize> {
    let bytes = rest.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'`' {
            let run = count_byte(bytes, index, b'`');
            if run == ticks {
                return Some(index);
            }
            index += run;
        } else {
            index += 1;
        }
    }
    None
}

fn should_trim_space_before(rest: &str) -> bool {
    matches!(
        rest.chars().next(),
        None | Some(
            ' ' | '\t'
                | '\n'
                | '\r'
                | '.'
                | ','
                | ';'
                | ':'
                | '!'
                | '?'
                | '。'
                | '，'
                | '；'
                | '：'
                | '！'
                | '？'
                | '、'
        )
    )
}

fn trim_trailing_spaces(buffer: &mut String) {
    while buffer.ends_with(' ') || buffer.ends_with('\t') {
        buffer.pop();
    }
}
