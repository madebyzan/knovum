use pulldown_cmark::{Event, Options, Parser, Tag};

/// Upper character budget per translated Markdown segment so long PDFs/articles stay responsive,
/// stream granular progress, and never overflow model context windows.
const MAX_SEGMENT_CHARS: usize = 3_600;

struct AtomicBlock<'a> {
    text: &'a str,
    is_heading: bool,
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
        let block_chars = block.text.chars().count();
        let exceeds = current_chars > 0 && current_chars + block_chars + 2 > MAX_SEGMENT_CHARS;
        let prefer_break = block.is_heading && current_chars >= MAX_SEGMENT_CHARS / 2;
        if exceeds || prefer_break {
            segments.push(std::mem::take(&mut current));
            current_chars = 0;
        }
        if !current.is_empty() {
            current.push_str("\n\n");
            current_chars += 2;
        }
        current.push_str(block.text);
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

fn push_gap<'a>(blocks: &mut Vec<AtomicBlock<'a>>, markdown: &'a str, start: usize, end: usize) {
    if end <= start {
        return;
    }
    let gap = markdown[start..end].trim_matches(['\r', '\n']);
    if !gap.trim().is_empty() {
        let is_heading = gap.trim_start().starts_with("<!-- Page ");
        blocks.push(AtomicBlock {
            text: gap,
            is_heading,
        });
    }
}

fn collect_atomic_blocks(markdown: &str) -> Vec<AtomicBlock<'_>> {
    let mut blocks = Vec::new();
    let mut depth = 0usize;
    let mut active: Option<(usize, usize, bool)> = None;
    let mut cursor = 0usize;

    for (event, range) in Parser::new_ext(markdown, Options::ENABLE_TABLES).into_offset_iter() {
        match event {
            Event::Start(tag) => {
                if depth == 0 {
                    push_gap(&mut blocks, markdown, cursor, range.start);
                    active = Some((range.start, range.end, matches!(tag, Tag::Heading { .. })));
                } else if let Some((_, ref mut end, _)) = active {
                    *end = (*end).max(range.end);
                }
                depth += 1;
            }
            Event::End(_) => {
                depth = depth.saturating_sub(1);
                if depth == 0 {
                    if let Some((start, end, is_tag_heading)) = active.take() {
                        let end = end.max(range.end);
                        let slice = markdown[start..end].trim_end_matches(['\r', '\n']);
                        if !slice.trim().is_empty() {
                            let is_heading =
                                is_tag_heading || slice.trim_start().starts_with("<!-- Page ");
                            blocks.push(AtomicBlock {
                                text: slice,
                                is_heading,
                            });
                        }
                        cursor = cursor.max(end);
                    }
                } else if let Some((_, ref mut end, _)) = active {
                    *end = (*end).max(range.end);
                }
            }
            _ => {
                if depth == 0 {
                    push_gap(&mut blocks, markdown, cursor, range.start);
                    let slice = markdown[range.start..range.end].trim_end_matches(['\r', '\n']);
                    if !slice.trim().is_empty() {
                        let is_heading = slice.trim_start().starts_with("<!-- Page ");
                        blocks.push(AtomicBlock {
                            text: slice,
                            is_heading,
                        });
                    }
                    cursor = cursor.max(range.end);
                } else if let Some((_, ref mut end, _)) = active {
                    *end = (*end).max(range.end);
                }
            }
        }
    }
    push_gap(&mut blocks, markdown, cursor, markdown.len());
    blocks
}
