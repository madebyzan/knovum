use pulldown_cmark::{Event, Tag, TagEnd};

use super::super::document::{Block, Inline, TableCell};
use super::{
    extended::{self, CellMeta},
    inline_html::{self, InlineMark},
    Reader,
};

impl<'a> Reader<'a> {
    pub(super) fn inlines(&mut self, end: TagEnd, depth: usize) -> Result<Vec<Inline>, String> {
        self.inlines_inner(end, depth, None)
    }

    pub(super) fn table_cell(&mut self, depth: usize) -> Result<TableCell, String> {
        let mut meta = CellMeta::default();
        let mut content = self.inlines_inner(TagEnd::TableCell, depth, Some(&mut meta))?;
        if meta.tone.is_some() || meta.alignment.is_some() {
            trim_cell_edge_whitespace(&mut content);
        }
        Ok(TableCell {
            content,
            tone: meta.tone,
            alignment: meta.alignment,
        })
    }

    fn inlines_inner(
        &mut self,
        end: TagEnd,
        depth: usize,
        mut cell_meta: Option<&mut CellMeta>,
    ) -> Result<Vec<Inline>, String> {
        Self::check_depth(depth)?;
        let mut output = Vec::new();
        let mut stack: Vec<(InlineMark, Vec<Inline>)> = Vec::new();
        while let Some(event) = self.next()? {
            if let Event::End(tag) = event {
                return if tag == end {
                    unwind_inline_stack(&mut output, &mut stack);
                    Ok(output)
                } else {
                    Err("Unexpected Markdown inline boundary".into())
                };
            }
            if let Event::Html(ref raw) | Event::InlineHtml(ref raw) = event {
                if let Some(meta) = cell_meta.as_deref_mut() {
                    if let Some(parsed) = extended::parse_cell_meta_html(raw) {
                        if parsed.tone.is_some() {
                            meta.tone = parsed.tone;
                        }
                        if parsed.alignment.is_some() {
                            meta.alignment = parsed.alignment;
                        }
                        continue;
                    }
                }
                if let Some(mark) = inline_html::parse_inline_open_tag(raw) {
                    Self::check_depth(depth + stack.len() + 1)?;
                    stack.push((mark, Vec::new()));
                    continue;
                }
                if let Some(close_name) = inline_html::parse_inline_close_tag(raw) {
                    close_inline_mark(&mut output, &mut stack, close_name);
                    continue;
                }
            }
            let next_depth = depth + stack.len() + 1;
            let target = stack
                .last_mut()
                .map_or(&mut output, |(_, children)| children);
            self.push_inline(event, next_depth, target)?;
        }
        Err("Unclosed Markdown inline element".into())
    }

    /// One event, as the content it adds. Raw HTML is the event that adds more than one thing -
    /// or nothing - so inline content is built through here rather than one value at a time.
    pub(super) fn push_inline(
        &mut self,
        event: Event<'a>,
        depth: usize,
        output: &mut Vec<Inline>,
    ) -> Result<(), String> {
        match event {
            Event::Html(value) | Event::InlineHtml(value) => super::html::read(&value, output),
            Event::Text(value) => push_plain_text(&value, output),
            event => output.push(self.inline(event, depth)?),
        }
        Ok(())
    }

    pub(super) fn inline(&mut self, event: Event<'a>, depth: usize) -> Result<Inline, String> {
        Self::check_depth(depth)?;
        Ok(match event {
            Event::Text(value) => Inline::Text(value.into_string()),
            Event::Code(value) => Inline::Code(value.into_string()),
            Event::InlineMath(value) => Inline::Math(value.into_string()),
            Event::DisplayMath(value) => Inline::DisplayMath(value.into_string()),
            Event::SoftBreak => Inline::SoftBreak,
            Event::HardBreak => Inline::HardBreak,
            Event::TaskListMarker(checked) => Inline::Task(checked),
            Event::Start(Tag::Strong) => Inline::Strong(self.inlines(TagEnd::Strong, depth + 1)?),
            Event::Start(Tag::Emphasis) => {
                Inline::Emphasis(self.inlines(TagEnd::Emphasis, depth + 1)?)
            }
            Event::Start(Tag::Strikethrough) => {
                Inline::Strike(self.inlines(TagEnd::Strikethrough, depth + 1)?)
            }
            Event::Start(Tag::Link { dest_url, .. }) => Inline::Link {
                url: dest_url.into_string(),
                content: self.inlines(TagEnd::Link, depth + 1)?,
            },
            Event::Start(Tag::Image { dest_url, .. }) => Inline::Image {
                destination: dest_url.into_string(),
                alt: self.inlines(TagEnd::Image, depth + 1)?,
            },
            _ => return Err("Unsupported Markdown element in document export".into()),
        })
    }
}

fn close_inline_mark(
    output: &mut Vec<Inline>,
    stack: &mut Vec<(InlineMark, Vec<Inline>)>,
    close_name: &str,
) {
    let Some(pos) = stack
        .iter()
        .rposition(|(mark, _)| mark.tag_name() == close_name)
    else {
        return;
    };
    while stack.len() > pos {
        if let Some((mark, children)) = stack.pop() {
            let parent = stack
                .last_mut()
                .map_or(&mut *output, |(_, parent_children)| parent_children);
            if !children.is_empty() {
                parent.push(mark.wrap(children));
            }
        }
    }
}

fn unwind_inline_stack(output: &mut Vec<Inline>, stack: &mut Vec<(InlineMark, Vec<Inline>)>) {
    while let Some((_, children)) = stack.pop() {
        let parent = stack
            .last_mut()
            .map_or(&mut *output, |(_, parent_children)| parent_children);
        parent.extend(children);
    }
}

fn trim_cell_edge_whitespace(content: &mut Vec<Inline>) {
    while let Some(Inline::Text(first)) = content.first_mut() {
        let trimmed = first.trim_start();
        if trimmed.is_empty() {
            content.remove(0);
        } else {
            if trimmed.len() != first.len() {
                *first = trimmed.to_owned();
            }
            break;
        }
    }
    while let Some(Inline::Text(last)) = content.last_mut() {
        let trimmed = last.trim_end();
        if trimmed.is_empty() {
            content.pop();
        } else {
            if trimmed.len() != last.len() {
                *last = trimmed.to_owned();
            }
            break;
        }
    }
}

/// Walks parsed document blocks after `pulldown_cmark` text events have coalesced and promotes
/// workspace `[Cn]` tokens inside `Inline::Text` into typed `Inline::Citation(n)` nodes.
/// Code blocks, inline code spans, and math nodes are untouched by construction.
pub(super) fn promote_citations(blocks: &mut [Block]) {
    for block in blocks {
        match block {
            Block::Paragraph(content) | Block::Heading { content, .. } => {
                promote_inline_slice(content);
            }
            Block::Quote(children)
            | Block::Callout {
                blocks: children, ..
            }
            | Block::Toggle {
                blocks: children, ..
            } => {
                promote_citations(children);
            }
            Block::List { items, .. } => {
                for item in items {
                    promote_citations(item);
                }
            }
            Block::Table(table) => {
                for cell in &mut table.header {
                    promote_inline_slice(&mut cell.content);
                }
                for row in &mut table.rows {
                    for cell in row {
                        promote_inline_slice(&mut cell.content);
                    }
                }
            }
            Block::Toc(_) | Block::Code { .. } | Block::Math(_) | Block::Rule => {}
        }
    }
}

fn promote_inline_slice(inlines: &mut Vec<Inline>) {
    let original = std::mem::take(inlines);
    inlines.reserve(original.len());
    for inline in original {
        match inline {
            Inline::Text(text) => push_text_with_citations(&text, inlines),
            Inline::Strong(mut children) => {
                promote_inline_slice(&mut children);
                inlines.push(Inline::Strong(children));
            }
            Inline::Emphasis(mut children) => {
                promote_inline_slice(&mut children);
                inlines.push(Inline::Emphasis(children));
            }
            Inline::Strike(mut children) => {
                promote_inline_slice(&mut children);
                inlines.push(Inline::Strike(children));
            }
            Inline::Underline(mut children) => {
                promote_inline_slice(&mut children);
                inlines.push(Inline::Underline(children));
            }
            Inline::Highlight { color, mut content } => {
                promote_inline_slice(&mut content);
                inlines.push(Inline::Highlight { color, content });
            }
            Inline::Color { rgb, mut content } => {
                promote_inline_slice(&mut content);
                inlines.push(Inline::Color { rgb, content });
            }
            Inline::Subscript(mut children) => {
                promote_inline_slice(&mut children);
                inlines.push(Inline::Subscript(children));
            }
            Inline::Superscript(mut children) => {
                promote_inline_slice(&mut children);
                inlines.push(Inline::Superscript(children));
            }
            Inline::Link { url, mut content } => {
                // Hyperlinks cannot nest interactive citation links; format inner `[Cn]` as plain `[n]`.
                flatten_link_citations(&mut content);
                inlines.push(Inline::Link { url, content });
            }
            other => inlines.push(other),
        }
    }
}

fn flatten_link_citations(inlines: &mut Vec<Inline>) {
    for inline in inlines {
        match inline {
            Inline::Text(text) => {
                let mut parts = Vec::new();
                push_text_with_citations(text, &mut parts);
                if parts.iter().any(|part| matches!(part, Inline::Citation(_))) {
                    let mut flattened = String::with_capacity(text.len());
                    for part in parts {
                        match part {
                            Inline::Text(chunk) => flattened.push_str(&chunk),
                            Inline::Citation(index) => {
                                flattened.push_str(&format!("[{index}]"));
                            }
                            _ => {}
                        }
                    }
                    *text = flattened;
                }
            }
            Inline::Strong(children)
            | Inline::Emphasis(children)
            | Inline::Strike(children)
            | Inline::Underline(children)
            | Inline::Highlight {
                content: children, ..
            }
            | Inline::Color {
                content: children, ..
            }
            | Inline::Subscript(children)
            | Inline::Superscript(children) => flatten_link_citations(children),
            _ => {}
        }
    }
}

fn push_plain_text(value: &str, output: &mut Vec<Inline>) {
    if value.is_empty() {
        return;
    }
    if let Some(Inline::Text(previous)) = output.last_mut() {
        previous.push_str(value);
    } else {
        output.push(Inline::Text(value.to_owned()));
    }
}

fn push_text_with_citations(text: &str, output: &mut Vec<Inline>) {
    let mut cursor = 0;
    let bytes = text.as_bytes();
    while cursor < bytes.len() {
        if bytes[cursor] == b'[' {
            if let Some((consumed, index)) = parse_citation_token(&text[cursor..]) {
                output.push(Inline::Citation(index));
                cursor += consumed;
                continue;
            }
        }
        let step = text[cursor..].chars().next().map_or(1, char::len_utf8);
        let next_bracket = text[cursor + step..]
            .find('[')
            .map_or(bytes.len(), |offset| cursor + step + offset);
        push_plain_text(&text[cursor..next_bracket], output);
        cursor = next_bracket;
    }
}

fn parse_citation_token(slice: &str) -> Option<(usize, u32)> {
    let close = slice.find(']')?;
    let digits = slice.get(1..close)?.strip_prefix('C')?;
    if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let index = digits.parse::<u32>().ok()?;
    (index > 0).then_some((close + 1, index))
}
