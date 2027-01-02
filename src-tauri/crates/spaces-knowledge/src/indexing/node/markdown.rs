use pulldown_cmark::{Event, Parser, Tag, TagEnd};
use serde_json::Value;

use crate::indexing::{self, KnowledgeChunkSeed};

pub(super) fn markdown_chunks(text: &str, revision: &str) -> Vec<KnowledgeChunkSeed> {
    if text.trim().is_empty() {
        return Vec::new();
    }
    let headings = collect_headings(text);
    let mut sections = Vec::new();
    let mut section_start = 0usize;
    let mut heading: Option<&str> = None;
    for (next_start, next_heading) in &headings {
        if *next_start > section_start {
            push_section(
                &mut sections,
                text,
                section_start,
                *next_start,
                heading,
                revision,
            );
        }
        section_start = *next_start;
        heading = Some(next_heading.as_str());
    }
    if section_start < text.len() {
        push_section(
            &mut sections,
            text,
            section_start,
            text.len(),
            heading,
            revision,
        );
    }
    if sections.is_empty() {
        push_section(&mut sections, text, 0, text.len(), None, revision);
    }
    sections
}

fn collect_headings(text: &str) -> Vec<(usize, String)> {
    let mut headings = Vec::new();
    let mut active: Option<(usize, String)> = None;
    for (event, range) in Parser::new(text).into_offset_iter() {
        match event {
            Event::Start(Tag::Heading { .. }) => {
                active = Some((range.start, String::new()));
            }
            Event::Text(segment) | Event::Code(segment) => {
                if let Some((_, ref mut buf)) = active {
                    buf.push_str(&segment);
                }
            }
            Event::SoftBreak | Event::HardBreak => {
                if let Some((_, ref mut buf)) = active {
                    buf.push(' ');
                }
            }
            Event::End(TagEnd::Heading(_)) => {
                if let Some((start_byte, raw_heading)) = active.take() {
                    let trimmed = raw_heading.trim();
                    if !trimmed.is_empty() {
                        headings.push((
                            start_byte,
                            knovum_documents::extraction::text::bounded_utf16_text(trimmed, 512),
                        ));
                    }
                }
            }
            _ => {}
        }
    }
    headings
}

fn push_section(
    output: &mut Vec<KnowledgeChunkSeed>,
    source: &str,
    start_byte: usize,
    end_byte: usize,
    heading: Option<&str>,
    revision: &str,
) {
    let raw = &source[start_byte..end_byte];
    let leading = raw.len() - raw.trim_start().len();
    let text = raw.trim();
    if text.is_empty() {
        return;
    }
    let exact_byte = start_byte + leading;
    let base_utf16 = source[..exact_byte].encode_utf16().count();
    for (part, passage) in indexing::split_passages_with_offsets(text)
        .into_iter()
        .enumerate()
    {
        let mut location = serde_json::json!({
            "kind":"markdown",
            "startOffset": base_utf16 + passage.start_offset,
            "endOffset": base_utf16 + passage.end_offset,
        });
        let mut metadata = serde_json::json!({"part": part});
        if let Some(heading) = heading {
            location["heading"] = Value::String(heading.to_owned());
            metadata["heading"] = Value::String(heading.to_owned());
        }
        let indexed_text = knovum_foundation::markdown_syntax::strip_wikilinks_plain(&passage.text);
        output.push(KnowledgeChunkSeed {
            kind: if heading.is_some() { "heading" } else { "text" },
            locator: indexing::locator(revision, location, &indexed_text),
            metadata,
            text: indexed_text,
        });
    }
}
