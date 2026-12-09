/// Shared Markdown fence and WikiLink (`[[Target]]` / `[[Target|Alias]]`) parsing primitives.
/// Owned at L0 (`foundation/`) so WikiLink extraction, search indexing, and document export all
/// agree on the exact same syntax rules without duplication.
pub(crate) fn parse_opening_fence(line: &str) -> Option<(char, usize)> {
    let indent = line.bytes().take_while(|&b| b == b' ').count();
    if indent > 3 {
        return None;
    }
    let rest = &line[indent..];
    let first = rest.chars().next()?;
    if first != '`' && first != '~' {
        return None;
    }
    let count = rest.chars().take_while(|&c| c == first).count();
    if count < 3 || (first == '`' && rest[count..].contains('`')) {
        return None;
    }
    Some((first, count))
}

pub(crate) fn is_closing_fence(trimmed: &str, fence_char: char, fence_len: usize) -> bool {
    let count = trimmed.chars().take_while(|&c| c == fence_char).count();
    count >= fence_len && trimmed.chars().all(|c| c == fence_char)
}

pub(crate) fn parse_wikilink_at(
    line: &str,
    start: usize,
) -> Option<(usize, String, Option<String>)> {
    let rest = &line[start + 2..];
    let close_offset = rest.find("]]")?;
    let inner = &rest[..close_offset];
    if inner.contains('[') || inner.contains(']') || inner.contains('\n') || inner.contains('\r') {
        return None;
    }
    let (raw_target, raw_alias) = match inner.split_once('|') {
        Some((t, a)) => {
            if a.contains('|') {
                return None;
            }
            (t, Some(a))
        }
        None => (inner, None),
    };
    let target = raw_target.trim();
    if target.is_empty() {
        return None;
    }
    let alias = raw_alias
        .map(str::trim)
        .filter(|a| !a.is_empty())
        .map(str::to_owned);
    Some((start + 2 + close_offset + 2, target.to_owned(), alias))
}

/// Replaces `[[Target|Alias]]` -> `Alias` and `[[Target]]` -> `Target` on a single Markdown line,
/// leaving inline code spans and valid `$` / `$$` math spans untouched.
pub(crate) fn strip_wikilinks_on_line(line: &str) -> String {
    if !line.contains("[[") {
        return line.to_owned();
    }
    let bytes = line.as_bytes();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'`' || bytes[i] == b'$' {
            let delim = bytes[i];
            let run = bytes[i..].iter().take_while(|&&b| b == delim).count();
            let valid_opener = !(delim == b'$' && run == 1)
                || (i + 1 < bytes.len() && !bytes[i + 1].is_ascii_whitespace());
            if valid_opener {
                if let Some(close) = find_closing_delim(bytes, i + run, delim, run) {
                    out.push_str(&line[i..close + run]);
                    i = close + run;
                    continue;
                }
            }
            out.push_str(&line[i..i + run]);
            i += run;
            continue;
        }
        if bytes[i] == b'[' && i + 1 < bytes.len() && bytes[i + 1] == b'[' {
            if let Some((end, target, alias)) = parse_wikilink_at(line, i) {
                out.push_str(alias.as_deref().unwrap_or(&target));
                i = end;
                continue;
            }
        }
        let ch = line[i..].chars().next().unwrap_or(' ');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

/// Strips `[[Target|Alias]]` -> `Alias` and `[[Target]]` -> `Target` across a multi-line
/// Markdown document while preserving fenced code blocks, inline code, and math spans.
pub(crate) fn strip_wikilinks_plain(markdown: &str) -> String {
    if !markdown.contains("[[") {
        return markdown.to_owned();
    }
    let mut out = String::with_capacity(markdown.len());
    let mut fence: Option<(char, usize)> = None;
    let mut first = true;
    for line in markdown.split('\n') {
        if !first {
            out.push('\n');
        }
        first = false;
        let trimmed_cr = line.strip_suffix('\r').unwrap_or(line);
        let trimmed = trimmed_cr.trim();
        if let Some((fc, fl)) = fence {
            if is_closing_fence(trimmed, fc, fl) {
                fence = None;
            }
            out.push_str(line);
            continue;
        }
        if let Some(opened) = parse_opening_fence(trimmed_cr) {
            fence = Some(opened);
            out.push_str(line);
            continue;
        }
        out.push_str(&strip_wikilinks_on_line(trimmed_cr));
        if line.ends_with('\r') {
            out.push('\r');
        }
    }
    out
}

fn find_closing_delim(bytes: &[u8], mut i: usize, delim: u8, run: usize) -> Option<usize> {
    while i < bytes.len() {
        if bytes[i] == delim {
            let found = bytes[i..].iter().take_while(|&&b| b == delim).count();
            if found == run {
                if delim == b'$' && run == 1 {
                    let preceded_by_ws = i > 0 && bytes[i - 1].is_ascii_whitespace();
                    let followed_by_digit = i + 1 < bytes.len() && bytes[i + 1].is_ascii_digit();
                    if preceded_by_ws || followed_by_digit {
                        i += found;
                        continue;
                    }
                }
                return Some(i);
            }
            i += found;
            continue;
        }
        i += 1;
    }
    None
}
