pub(super) fn visit_non_code_lines<F>(input: &str, mut on_line: F)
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

pub(super) fn scan_line_brackets<F>(line: &str, mut on_indices: F)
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

/// Parses `[C5]` or comma-grouped `[C5, C12]` at the start of `slice`, returning `(bytes_consumed, indices)`.
pub(super) fn parse_citation_bracket(slice: &str) -> Option<(usize, Vec<usize>)> {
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

pub(super) fn opening_fence(trimmed: &str) -> Option<(char, usize)> {
    let first = trimmed.chars().next()?;
    if first != '`' && first != '~' {
        return None;
    }
    let len = trimmed.chars().take_while(|&ch| ch == first).count();
    (len >= 3).then_some((first, len))
}

pub(super) fn is_closing_fence(trimmed: &str, fence_char: char, min_len: usize) -> bool {
    let len = trimmed.chars().take_while(|&ch| ch == fence_char).count();
    len >= min_len && trimmed[len * fence_char.len_utf8()..].trim().is_empty()
}

pub(super) fn count_byte(bytes: &[u8], start: usize, target: u8) -> usize {
    bytes[start..]
        .iter()
        .take_while(|&&byte| byte == target)
        .count()
}

pub(super) fn find_closing_backticks(rest: &str, ticks: usize) -> Option<usize> {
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

pub(super) fn should_trim_space_before(rest: &str) -> bool {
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

pub(super) fn trim_trailing_spaces(buffer: &mut String) {
    while buffer.ends_with(' ') || buffer.ends_with('\t') {
        buffer.pop();
    }
}
