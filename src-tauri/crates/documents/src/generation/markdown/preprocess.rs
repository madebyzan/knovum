use knovum_foundation_core::markdown_syntax::{
    is_closing_fence, parse_opening_fence, strip_wikilinks_on_line,
};

use super::extended::{
    is_details_close_line, is_details_open_line, is_directive_open, is_summary_line, is_toc_marker,
};

/// Preprocesses Knovum-authored Markdown before `pulldown-cmark` parsing:
/// - Strips standalone `&nbsp;` / U+00A0 empty-paragraph placeholders outside fenced code blocks.
/// - Unwraps `:::gallery{...}` and `:::split{...}` directive fences so inner images and blocks
///   export cleanly without leaking raw directive syntax into HTML, DOCX, PDF, PPTX, or TXT.
/// - Isolates `<details>`, `<summary>...</summary>`, and `</details>` boundaries with blank lines
///   so `pulldown-cmark` parses inner Markdown blocks natively.
/// - Preserves standalone `[TOC]` / `[[toc]]` markers (normalized to `[TOC]`) before wikilink
///   stripping, and replaces `[[Target|Alias]]` / `[[Target]]` with clean display labels.
pub(crate) fn clean(markdown: &str) -> String {
    let mut output = String::with_capacity(markdown.len());
    let mut fence: Option<(char, usize)> = None;
    let mut directive_depth = 0usize;
    let mut first = true;

    for line in markdown.split('\n') {
        let trimmed_cr = line.strip_suffix('\r').unwrap_or(line);
        let trimmed = trimmed_cr.trim();

        if let Some((fence_char, fence_len)) = fence {
            if is_closing_fence(trimmed, fence_char, fence_len) {
                fence = None;
            }
            push_line(&mut output, trimmed_cr, &mut first);
            continue;
        }

        if let Some(opened) = parse_opening_fence(trimmed_cr) {
            fence = Some(opened);
            push_line(&mut output, trimmed_cr, &mut first);
            continue;
        }

        if is_directive_open(trimmed) {
            directive_depth += 1;
            continue;
        }
        if directive_depth > 0 && trimmed == ":::" {
            directive_depth -= 1;
            continue;
        }

        if is_details_open_line(trimmed)
            || is_details_close_line(trimmed)
            || is_summary_line(trimmed)
        {
            push_line(&mut output, "", &mut first);
            push_line(&mut output, trimmed, &mut first);
            push_line(&mut output, "", &mut first);
            continue;
        }

        if is_toc_marker(trimmed) {
            push_line(&mut output, "[TOC]", &mut first);
            continue;
        }

        if is_nbsp_only_line(trimmed) {
            push_line(&mut output, "", &mut first);
            continue;
        }

        let cleaned_line = strip_wikilinks_on_line(trimmed_cr);
        push_line(&mut output, &cleaned_line, &mut first);
    }

    output
}

fn push_line(output: &mut String, line: &str, first: &mut bool) {
    if !*first {
        output.push('\n');
    }
    *first = false;
    output.push_str(line);
}

fn is_nbsp_only_line(trimmed: &str) -> bool {
    if trimmed.is_empty() {
        return false;
    }
    let mut rest = trimmed;
    while !rest.is_empty() {
        if let Some(after) = rest.strip_prefix("&nbsp;") {
            rest = after.trim_start();
        } else if let Some(after) = rest.strip_prefix('\u{a0}') {
            rest = after.trim_start();
        } else {
            return false;
        }
    }
    true
}
