use super::super::document::{Alignment, Block, CellTone, Inline, TocHeading};

/// Returns true if a trimmed line opens a layout directive fence (`:::gallery` or `:::split`).
pub(super) fn is_directive_open(trimmed: &str) -> bool {
    for prefix in [":::gallery", ":::split"] {
        if let Some(rest) = trimmed.strip_prefix(prefix) {
            let rest = rest.trim();
            if rest.is_empty() || (rest.starts_with('{') && rest.ends_with('}')) {
                return true;
            }
        }
    }
    false
}

/// Returns true if a trimmed line or paragraph text represents a Table of Contents marker.
pub(super) fn is_toc_marker(trimmed: &str) -> bool {
    trimmed.eq_ignore_ascii_case("[toc]") || trimmed.eq_ignore_ascii_case("[[toc]]")
}

/// Returns true if a trimmed line starts an HTML `<details>` block.
pub(super) fn is_details_open_line(trimmed: &str) -> bool {
    let lower = trimmed.to_ascii_lowercase();
    lower.starts_with("<details>") || lower.starts_with("<details ")
}

/// Returns true if a trimmed line is a closing `</details>` tag.
pub(super) fn is_details_close_line(trimmed: &str) -> bool {
    trimmed.eq_ignore_ascii_case("</details>")
}

/// Returns true if a trimmed line is a standalone `<summary>...</summary>` tag.
pub(super) fn is_summary_line(trimmed: &str) -> bool {
    let lower = trimmed.to_ascii_lowercase();
    (lower.starts_with("<summary>") || lower.starts_with("<summary "))
        && lower.ends_with("</summary>")
}

/// Parses an HTML block that opens a `<details>` toggle, returning `Some(optional_summary)`.
pub(super) fn parse_details_open_block(raw: &str) -> Option<Option<String>> {
    let trimmed = raw.trim();
    if !is_details_open_line(trimmed) {
        return None;
    }
    Some(extract_summary_text(trimmed))
}

/// Returns true if an HTML block is solely a closing `</details>` tag.
pub(super) fn is_details_close_block(raw: &str) -> bool {
    is_details_close_line(raw.trim())
}

/// Extracts plain summary text from a `<summary>...</summary>` fragment if present.
pub(super) fn extract_summary_text(raw: &str) -> Option<String> {
    let lower = raw.to_ascii_lowercase();
    let start_idx = lower.find("<summary")?;
    let after_open = &raw[start_idx + "<summary".len()..];
    let gt_offset = after_open.find('>')?;
    let body_start = start_idx + "<summary".len() + gt_offset + 1;
    let body_lower = &lower[body_start..];
    let end_offset = body_lower.find("</summary>")?;
    let inner = &raw[body_start..body_start + end_offset];
    let mut inlines = Vec::new();
    super::html::read(inner, &mut inlines);
    let text = super::super::text::inline_text(&inlines, false);
    let cleaned = text.trim();
    (!cleaned.is_empty()).then(|| cleaned.to_owned())
}

/// Metadata extracted from table-cell HTML comments (`<!-- bg:tone -->`, `<!-- align:dir -->`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) struct CellMeta {
    pub tone: Option<CellTone>,
    pub alignment: Option<Alignment>,
}

/// Parses one or more `<!-- bg:... -->` / `<!-- align:... -->` comments inside an inline HTML token.
/// Returns `Some(meta)` only when the entire token consists exclusively of recognized cell comments
/// (and optional whitespace), so normal prose HTML is never swallowed.
pub(super) fn parse_cell_meta_html(raw: &str) -> Option<CellMeta> {
    let mut rest = raw.trim();
    if rest.is_empty() {
        return None;
    }
    let mut meta = CellMeta::default();
    let mut matched_any = false;
    while !rest.is_empty() {
        let after_open = rest.strip_prefix("<!--")?;
        let (body, tail) = after_open.split_once("-->")?;
        let token = body.trim();
        if let Some(tone_name) = strip_prefix_ignore_ascii_case(token, "bg:") {
            meta.tone = Some(CellTone::from_name(tone_name)?);
            matched_any = true;
        } else {
            let align_name = strip_prefix_ignore_ascii_case(token, "align:")?;
            meta.alignment = Some(Alignment::from_name(align_name)?);
            matched_any = true;
        }
        rest = tail.trim();
    }
    matched_any.then_some(meta)
}

/// Promotes `==highlighted text==` inside `Inline::Text` into `Inline::Highlight` nodes.
/// Code blocks, inline code spans, and math nodes are untouched by construction.
pub(super) fn promote_highlights(blocks: &mut [Block]) {
    for block in blocks {
        match block {
            Block::Paragraph(content) | Block::Heading { content, .. } => {
                promote_inline_highlights(content);
            }
            Block::Quote(children)
            | Block::Callout {
                blocks: children, ..
            }
            | Block::Toggle {
                blocks: children, ..
            } => promote_highlights(children),
            Block::List { items, .. } => {
                for item in items {
                    promote_highlights(item);
                }
            }
            Block::Table(table) => {
                for cell in &mut table.header {
                    promote_inline_highlights(&mut cell.content);
                }
                for row in &mut table.rows {
                    for cell in row {
                        promote_inline_highlights(&mut cell.content);
                    }
                }
            }
            Block::Toc(_) | Block::Code { .. } | Block::Math(_) | Block::Rule => {}
        }
    }
}

fn promote_inline_highlights(inlines: &mut Vec<Inline>) {
    let original = std::mem::take(inlines);
    inlines.reserve(original.len());
    for inline in original {
        match inline {
            Inline::Text(text) => push_text_with_highlights(&text, inlines),
            Inline::Strong(mut children) => {
                promote_inline_highlights(&mut children);
                inlines.push(Inline::Strong(children));
            }
            Inline::Emphasis(mut children) => {
                promote_inline_highlights(&mut children);
                inlines.push(Inline::Emphasis(children));
            }
            Inline::Strike(mut children) => {
                promote_inline_highlights(&mut children);
                inlines.push(Inline::Strike(children));
            }
            Inline::Underline(mut children) => {
                promote_inline_highlights(&mut children);
                inlines.push(Inline::Underline(children));
            }
            Inline::Highlight { color, mut content } => {
                promote_inline_highlights(&mut content);
                inlines.push(Inline::Highlight { color, content });
            }
            Inline::Color { rgb, mut content } => {
                promote_inline_highlights(&mut content);
                inlines.push(Inline::Color { rgb, content });
            }
            Inline::Subscript(mut children) => {
                promote_inline_highlights(&mut children);
                inlines.push(Inline::Subscript(children));
            }
            Inline::Superscript(mut children) => {
                promote_inline_highlights(&mut children);
                inlines.push(Inline::Superscript(children));
            }
            Inline::Link { url, mut content } => {
                promote_inline_highlights(&mut content);
                inlines.push(Inline::Link { url, content });
            }
            other => inlines.push(other),
        }
    }
}

fn push_text_with_highlights(text: &str, output: &mut Vec<Inline>) {
    let mut rest = text;
    while let Some(start) = rest.find("==") {
        let before = &rest[..start];
        let after_open = &rest[start + 2..];
        let Some(end) = after_open.find("==") else {
            break;
        };
        let inner = &after_open[..end];
        if inner.is_empty() || inner.starts_with('=') {
            push_plain(output, &rest[..start + 2]);
            rest = after_open;
            continue;
        }
        if !before.is_empty() {
            push_plain(output, before);
        }
        output.push(Inline::Highlight {
            color: None,
            content: vec![Inline::Text(inner.to_owned())],
        });
        rest = &after_open[end + 2..];
    }
    if !rest.is_empty() {
        push_plain(output, rest);
    }
}

fn push_plain(output: &mut Vec<Inline>, text: &str) {
    if text.is_empty() {
        return;
    }
    if let Some(Inline::Text(prev)) = output.last_mut() {
        prev.push_str(text);
    } else {
        output.push(Inline::Text(text.to_owned()));
    }
}

/// Populates all `Block::Toc` placeholders with the headings collected from the document tree.
pub(super) fn populate_toc(blocks: &mut [Block]) {
    let mut headings = Vec::new();
    collect_headings(blocks, &mut headings);
    fill_toc(blocks, &headings);
}

fn collect_headings(blocks: &[Block], out: &mut Vec<TocHeading>) {
    for block in blocks {
        match block {
            Block::Heading { level, content } => {
                let text = super::super::text::inline_text(content, false)
                    .trim()
                    .to_owned();
                if !text.is_empty() {
                    out.push(TocHeading {
                        level: *level,
                        text,
                    });
                }
            }
            Block::Quote(children)
            | Block::Callout {
                blocks: children, ..
            }
            | Block::Toggle {
                blocks: children, ..
            } => collect_headings(children, out),
            Block::List { items, .. } => {
                for item in items {
                    collect_headings(item, out);
                }
            }
            Block::Paragraph(_)
            | Block::Toc(_)
            | Block::Code { .. }
            | Block::Table(_)
            | Block::Math(_)
            | Block::Rule => {}
        }
    }
}

fn fill_toc(blocks: &mut [Block], headings: &[TocHeading]) {
    for block in blocks {
        match block {
            Block::Toc(entries) => {
                *entries = headings
                    .iter()
                    .map(|entry| TocHeading {
                        level: entry.level,
                        text: entry.text.clone(),
                    })
                    .collect();
            }
            Block::Quote(children)
            | Block::Callout {
                blocks: children, ..
            }
            | Block::Toggle {
                blocks: children, ..
            } => fill_toc(children, headings),
            Block::List { items, .. } => {
                for item in items {
                    fill_toc(item, headings);
                }
            }
            Block::Paragraph(_)
            | Block::Heading { .. }
            | Block::Code { .. }
            | Block::Table(_)
            | Block::Math(_)
            | Block::Rule => {}
        }
    }
}

fn strip_prefix_ignore_ascii_case<'a>(value: &'a str, prefix: &str) -> Option<&'a str> {
    let head = value.get(..prefix.len())?;
    head.eq_ignore_ascii_case(prefix)
        .then(|| &value[prefix.len()..])
}
