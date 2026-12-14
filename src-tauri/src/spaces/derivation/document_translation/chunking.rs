/// Upper character budget per translated Markdown chunk so long PDFs/articles stay responsive,
/// stream granular progress, and never overflow model context windows.
const MAX_SEGMENT_CHARS: usize = 3_600;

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
        let block_chars = block.chars().count();
        let is_heading =
            block.trim_start().starts_with('#') || block.trim_start().starts_with("<!-- Page ");
        let exceeds = current_chars > 0 && current_chars + block_chars + 2 > MAX_SEGMENT_CHARS;
        let prefer_break = is_heading && current_chars >= MAX_SEGMENT_CHARS / 2;
        if exceeds || prefer_break {
            segments.push(std::mem::take(&mut current));
            current_chars = 0;
        }
        if !current.is_empty() {
            current.push_str("\n\n");
            current_chars += 2;
        }
        current.push_str(&block);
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

/// Lightweight script-based source language detector for metadata output and diagnostics.
pub(crate) fn detect_source_language(text: &str) -> Option<&'static str> {
    let mut han = 0usize;
    let mut kana = 0usize;
    let mut hangul = 0usize;
    let mut cyrillic = 0usize;
    let mut arabic = 0usize;
    let mut latin = 0usize;

    for ch in text.chars().take(6_000) {
        match ch as u32 {
            0x3040..=0x30FF | 0x31F0..=0x31FF => kana += 1,
            0xAC00..=0xD7AF | 0x1100..=0x11FF => hangul += 1,
            0x4E00..=0x9FFF | 0x3400..=0x4DBF => han += 1,
            0x0400..=0x04FF => cyrillic += 1,
            0x0600..=0x06FF => arabic += 1,
            0x0041..=0x005A | 0x0061..=0x007A => latin += 1,
            _ => {}
        }
    }

    if kana >= 4 {
        return Some("ja");
    }
    if hangul >= 4 {
        return Some("ko");
    }
    if han >= 6 && han * 3 >= latin {
        return Some("zh-CN");
    }
    if cyrillic >= 8 && cyrillic >= latin {
        return Some("ru");
    }
    if arabic >= 8 && arabic >= latin {
        return Some("ar");
    }
    if latin >= 12 {
        return Some("en");
    }
    None
}

fn collect_atomic_blocks(markdown: &str) -> Vec<String> {
    let mut blocks = Vec::new();
    let mut current = Vec::new();
    let mut in_fence = false;

    for line in markdown.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            current.push(line);
            continue;
        }
        if !in_fence && trimmed.is_empty() {
            if !current.is_empty() {
                blocks.push(current.join("\n"));
                current.clear();
            }
            continue;
        }
        current.push(line);
    }
    if !current.is_empty() {
        blocks.push(current.join("\n"));
    }
    blocks
}
