use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, Tag, TagEnd};

use super::super::document::{Block, CalloutKind, Inline};
use super::{extended, Reader};

impl Reader<'_> {
    pub(super) fn blocks(
        &mut self,
        end: Option<TagEnd>,
        depth: usize,
    ) -> Result<Vec<Block>, String> {
        self.blocks_until(end, false, None, depth)
    }

    fn blocks_until(
        &mut self,
        end: Option<TagEnd>,
        stop_on_details_close: bool,
        mut pending_summary: Option<&mut Option<String>>,
        depth: usize,
    ) -> Result<Vec<Block>, String> {
        Self::check_depth(depth)?;
        let mut blocks = Vec::new();
        let mut loose = Vec::new();
        while let Some(event) = self.next()? {
            if let Event::End(tag) = event {
                if Some(tag) != end {
                    return Err("Unexpected Markdown block boundary".into());
                }
                flush(&mut blocks, &mut loose);
                return Ok(blocks);
            }
            let block = match event {
                Event::Start(Tag::Paragraph) => {
                    paragraph_block(self.inlines(TagEnd::Paragraph, depth + 1)?)
                }
                Event::Start(Tag::Heading { level, .. }) => Block::Heading {
                    level: heading_level(level),
                    content: self.inlines(TagEnd::Heading(level), depth + 1)?,
                },
                Event::Start(Tag::BlockQuote(kind)) => {
                    quote_or_callout(self.blocks(Some(TagEnd::BlockQuote(kind)), depth + 1)?)
                }
                Event::Start(Tag::CodeBlock(kind)) => self.code_block(kind)?,
                Event::Start(Tag::List(start)) => self.list(start, depth + 1)?,
                Event::Start(Tag::Table(alignments)) => self.table(alignments, depth + 1)?,
                Event::Rule => Block::Rule,
                // Markdown hands a whole block to HTML to lay something out. Details/summary
                // toggles become structured blocks; other HTML contributes the prose it wraps.
                Event::Start(Tag::HtmlBlock) => {
                    let raw = self.read_html_block(depth + 1)?;
                    if stop_on_details_close && extended::is_details_close_block(&raw) {
                        flush(&mut blocks, &mut loose);
                        return Ok(blocks);
                    }
                    if let Some(initial_summary) = extended::parse_details_open_block(&raw) {
                        flush(&mut blocks, &mut loose);
                        let toggle = self.read_toggle(initial_summary, depth + 1)?;
                        blocks.push(toggle);
                        continue;
                    }
                    if blocks.is_empty() && loose.is_empty() {
                        if let Some(slot) = pending_summary.as_deref_mut() {
                            if slot.is_none() {
                                if let Some(summary) = extended::extract_summary_text(&raw) {
                                    *slot = Some(summary);
                                    continue;
                                }
                            }
                        }
                    }
                    super::html::read(&raw, &mut loose);
                    continue;
                }
                event => {
                    self.push_inline(event, depth + 1, &mut loose)?;
                    continue;
                }
            };
            flush(&mut blocks, &mut loose);
            blocks.push(block);
        }
        if end.is_some() {
            return Err("Unclosed Markdown block".into());
        }
        flush(&mut blocks, &mut loose);
        Ok(blocks)
    }

    fn read_toggle(
        &mut self,
        mut summary: Option<String>,
        depth: usize,
    ) -> Result<Block, String> {
        let blocks = self.blocks_until(None, true, Some(&mut summary), depth)?;
        Ok(Block::Toggle {
            summary: summary.unwrap_or_else(|| "Details".into()),
            blocks,
        })
    }

    fn read_html_block(&mut self, depth: usize) -> Result<String, String> {
        Self::check_depth(depth)?;
        let mut raw = String::new();
        while let Some(event) = self.next()? {
            match event {
                Event::End(TagEnd::HtmlBlock) => return Ok(raw),
                Event::Html(value) | Event::InlineHtml(value) | Event::Text(value) => {
                    raw.push_str(&value);
                }
                _ => {}
            }
        }
        Err("Unclosed Markdown HTML block".into())
    }

    fn code_block(&mut self, kind: CodeBlockKind<'_>) -> Result<Block, String> {
        let language = match kind {
            CodeBlockKind::Fenced(info) => info.split_whitespace().next().unwrap_or("").to_owned(),
            CodeBlockKind::Indented => String::new(),
        };
        let mut text = String::new();
        while let Some(event) = self.next()? {
            match event {
                Event::Text(value) => text.push_str(&value),
                Event::End(TagEnd::CodeBlock) => return Ok(Block::Code { language, text }),
                _ => return Err("Unexpected Markdown code-block event".into()),
            }
        }
        Err("Unclosed Markdown code block".into())
    }
}

fn quote_or_callout(mut blocks: Vec<Block>) -> Block {
    let Some(Block::Paragraph(first_inlines)) = blocks.first_mut() else {
        return Block::Quote(blocks);
    };
    let Some(Inline::Text(first_text)) = first_inlines.first_mut() else {
        return Block::Quote(blocks);
    };
    let Some((kind, rest)) = parse_callout_marker(first_text) else {
        return Block::Quote(blocks);
    };
    if rest.is_empty() {
        first_inlines.remove(0);
        if matches!(
            first_inlines.first(),
            Some(Inline::SoftBreak | Inline::HardBreak)
        ) {
            first_inlines.remove(0);
        }
    } else {
        *first_text = rest.to_owned();
    }
    if first_inlines.is_empty() {
        blocks.remove(0);
    }
    Block::Callout { kind, blocks }
}

fn parse_callout_marker(text: &str) -> Option<(CalloutKind, &str)> {
    let trimmed = text.trim_start();
    let after_open = trimmed.strip_prefix("[!")?;
    let (kind_raw, rest) = after_open.split_once(']')?;
    let kind = if kind_raw.eq_ignore_ascii_case("NOTE") {
        CalloutKind::Note
    } else if kind_raw.eq_ignore_ascii_case("TIP") {
        CalloutKind::Tip
    } else if kind_raw.eq_ignore_ascii_case("IMPORTANT") {
        CalloutKind::Important
    } else if kind_raw.eq_ignore_ascii_case("WARNING") {
        CalloutKind::Warning
    } else if kind_raw.eq_ignore_ascii_case("CAUTION") {
        CalloutKind::Caution
    } else {
        return None;
    };
    if !rest.is_empty() && !rest.starts_with(char::is_whitespace) {
        return None;
    }
    Some((kind, rest.trim_start()))
}

fn paragraph_block(content: Vec<Inline>) -> Block {
    if let [Inline::Text(text)] = content.as_slice() {
        if extended::is_toc_marker(text.trim()) {
            return Block::Toc(Vec::new());
        }
    }
    let mut display_math: Option<&str> = None;
    for inline in &content {
        match inline {
            Inline::DisplayMath(latex) if display_math.is_none() => display_math = Some(latex),
            Inline::SoftBreak => {}
            Inline::Text(text) if text.trim().is_empty() => {}
            _ => return Block::Paragraph(content),
        }
    }
    match display_math {
        Some(latex) => Block::Math(latex.to_owned()),
        None => Block::Paragraph(content),
    }
}

fn flush(blocks: &mut Vec<Block>, loose: &mut Vec<Inline>) {
    if !loose.is_empty() {
        blocks.push(Block::Paragraph(std::mem::take(loose)));
    }
}

fn heading_level(level: HeadingLevel) -> u8 {
    match level {
        HeadingLevel::H1 => 1,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    }
}
