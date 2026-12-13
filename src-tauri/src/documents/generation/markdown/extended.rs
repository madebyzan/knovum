use super::super::document::{Alignment, Block, CellTone, Inline, TocEntry};

/// Inline HTML formatting tag recognized during Markdown inline parsing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum InlineMark {
    Underline,
    Highlight(Option<[u8; 3]>),
    Color([u8; 3]),
    Subscript,
    Superscript,
}

impl InlineMark {
    pub(super) const fn tag_name(self) -> &'static str {
        match self {
            Self::Underline => "u",
            Self::Highlight(_) => "mark",
            Self::Color(_) => "span",
            Self::Subscript => "sub",
            Self::Superscript => "sup",
        }
    }

    pub(super) fn wrap(self, content: Vec<Inline>) -> Inline {
        match self {
            Self::Underline => Inline::Underline(content),
            Self::Highlight(color) => Inline::Highlight { color, content },
            Self::Color(rgb) => Inline::Color { rgb, content },
            Self::Subscript => Inline::Subscript(content),
            Self::Superscript => Inline::Superscript(content),
        }
    }
}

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
        } else if let Some(align_name) = strip_prefix_ignore_ascii_case(token, "align:") {
            meta.alignment = Some(Alignment::from_name(align_name)?);
            matched_any = true;
        } else {
            return None;
        }
        rest = tail.trim();
    }
    matched_any.then_some(meta)
}

/// Parses an opening inline formatting HTML tag (`<u>`, `<sub>`, `<sup>`, `<mark>`, `<span style="color:...">`).
pub(super) fn parse_inline_open_tag(raw: &str) -> Option<InlineMark> {
    let trimmed = raw.trim();
    if !trimmed.starts_with('<') || !trimmed.ends_with('>') {
        return None;
    }
    let inner = trimmed[1..trimmed.len() - 1].trim();
    if inner.starts_with('/') || inner.starts_with('!') || inner.ends_with('/') {
        return None;
    }
    let name = inner
        .split(|c: char| c.is_whitespace() || c == '/')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    match name.as_str() {
        "u" => Some(InlineMark::Underline),
        "sub" => Some(InlineMark::Subscript),
        "sup" => Some(InlineMark::Superscript),
        "mark" => {
            let color = extract_attr(inner, "data-color")
                .and_then(|v| parse_css_color(&v))
                .or_else(|| {
                    extract_attr(inner, "style")
                        .and_then(|s| {
                            extract_css_property(&s, "background-color")
                                .or_else(|| extract_css_property(&s, "background"))
                        })
                        .and_then(|v| parse_css_color(&v))
                });
            Some(InlineMark::Highlight(color))
        }
        "span" => {
            let style = extract_attr(inner, "style")?;
            let color_val = extract_css_property(&style, "color")?;
            let rgb = parse_css_color(&color_val)?;
            Some(InlineMark::Color(rgb))
        }
        _ => None,
    }
}

/// Parses a closing inline formatting HTML tag (`</u>`, `</sub>`, `</sup>`, `</mark>`, `</span>`).
pub(super) fn parse_inline_close_tag(raw: &str) -> Option<&'static str> {
    let trimmed = raw.trim();
    if !trimmed.starts_with("</") || !trimmed.ends_with('>') {
        return None;
    }
    let name = trimmed[2..trimmed.len() - 1].trim().to_ascii_lowercase();
    match name.as_str() {
        "u" => Some("u"),
        "mark" => Some("mark"),
        "span" => Some("span"),
        "sub" => Some("sub"),
        "sup" => Some("sup"),
        _ => None,
    }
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

fn collect_headings(blocks: &[Block], out: &mut Vec<TocEntry>) {
    for block in blocks {
        match block {
            Block::Heading { level, content } => {
                let text = super::super::text::inline_text(content, false)
                    .trim()
                    .to_owned();
                if !text.is_empty() {
                    out.push(TocEntry {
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

fn fill_toc(blocks: &mut [Block], headings: &[TocEntry]) {
    for block in blocks {
        match block {
            Block::Toc(entries) => {
                *entries = headings
                    .iter()
                    .map(|entry| TocEntry {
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

/// Parses hex (`#rgb`, `#rrggbb`), `rgb(...)`, `rgba(...)`, CSS theme variables, and named colors.
pub(super) fn parse_css_color(value: &str) -> Option<[u8; 3]> {
    let value = value.trim();
    if let Some(hex) = value.strip_prefix('#') {
        return parse_hex(hex);
    }
    let lower = value.to_ascii_lowercase();
    if let Some(inner) = lower
        .strip_prefix("rgb(")
        .or_else(|| lower.strip_prefix("rgba("))
        .and_then(|s| s.strip_suffix(')'))
    {
        let mut parts = inner.split(',').map(|p| p.trim());
        let r = parts.next()?.parse::<u8>().ok()?;
        let g = parts.next()?.parse::<u8>().ok()?;
        let b = parts.next()?.parse::<u8>().ok()?;
        return Some([r, g, b]);
    }
    match lower.as_str() {
        "black" => Some([0x11, 0x18, 0x27]),
        "white" => Some([0xFF, 0xFF, 0xFF]),
        "red" => Some([0xDC, 0x26, 0x26]),
        "orange" => Some([0xD9, 0x77, 0x06]),
        "yellow" => Some([0xCA, 0x8A, 0x04]),
        "green" => Some([0x16, 0xA3, 0x4A]),
        "blue" => Some([0x25, 0x63, 0xEB]),
        "purple" => Some([0x7C, 0x3A, 0xED]),
        "pink" => Some([0xDB, 0x27, 0x77]),
        "gray" | "grey" => Some([0x6B, 0x72, 0x80]),
        "var(--color-content-yellow-subtle)" => Some([0xFE, 0xF0, 0x8A]),
        "var(--color-content-green-subtle)" => Some([0xBB, 0xF7, 0xD0]),
        "var(--color-content-blue-subtle)" => Some([0xBF, 0xDB, 0xFE]),
        "var(--color-content-pink-subtle)" => Some([0xFB, 0xCF, 0xE8]),
        "var(--color-content-purple-subtle)" => Some([0xE9, 0xD5, 0xFF]),
        "var(--color-content-red-subtle)" => Some([0xFE, 0xCA, 0xCA]),
        "var(--color-content-gray-subtle)" => Some([0xE5, 0xE7, 0xEB]),
        _ => None,
    }
}

fn parse_hex(hex: &str) -> Option<[u8; 3]> {
    let expanded;
    let hex = if hex.len() == 3 {
        expanded = hex.chars().flat_map(|c| [c, c]).collect::<String>();
        expanded.as_str()
    } else {
        hex
    };
    if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let number = u32::from_str_radix(hex, 16).ok()?;
    Some([(number >> 16) as u8, (number >> 8) as u8, number as u8])
}

fn strip_prefix_ignore_ascii_case<'a>(value: &'a str, prefix: &str) -> Option<&'a str> {
    let head = value.get(..prefix.len())?;
    head.eq_ignore_ascii_case(prefix)
        .then(|| &value[prefix.len()..])
}

fn extract_attr(tag_inner: &str, name: &str) -> Option<String> {
    let lowered = tag_inner.to_ascii_lowercase();
    let mut from = 0;
    while let Some(found) = lowered[from..].find(name) {
        let at = from + found;
        from = at + name.len();
        let separated = lowered[..at]
            .chars()
            .next_back()
            .is_none_or(char::is_whitespace);
        if separated && lowered[from..].trim_start().starts_with('=') {
            let assignment = tag_inner[from..].trim_start();
            let value = assignment[1..].trim_start();
            let quote = value.chars().next().filter(|c| *c == '"' || *c == '\'');
            let rest = if quote.is_some() { &value[1..] } else { value };
            let end = match quote {
                Some(q) => rest.find(q),
                None => rest.find(char::is_whitespace),
            };
            return Some(rest[..end.unwrap_or(rest.len())].trim().to_owned());
        }
    }
    None
}

fn extract_css_property(style: &str, property: &str) -> Option<String> {
    for decl in style.split(';') {
        let Some((key, val)) = decl.split_once(':') else {
            continue;
        };
        if key.trim().eq_ignore_ascii_case(property) {
            let val = val.trim();
            if !val.is_empty() {
                return Some(val.to_owned());
            }
        }
    }
    None
}
