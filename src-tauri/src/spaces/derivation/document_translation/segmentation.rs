/// Upper character budget per translated Markdown segment so long PDFs/articles stay responsive,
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
