use office_oxide::ir::{Element, InlineContent, TextSpan, UnderlineStyle, VerticalAlign};

use super::super::{
    document::{Inline, CITATION_LINK_PREFIX, DEFAULT_HIGHLIGHT_RGB},
    images::Images,
};

pub(super) fn text(content: &[Inline]) -> Result<Vec<InlineContent>, String> {
    let mut output = Vec::new();
    flatten(content, &TextSpan::default(), &mut output)?;
    Ok(output)
}

fn apply_container_mark<'a>(
    inline: &'a Inline,
    span: &mut TextSpan,
) -> Result<Option<&'a [Inline]>, String> {
    match inline {
        Inline::Strong(children) => {
            span.bold = true;
            Ok(Some(children))
        }
        Inline::Emphasis(children) => {
            span.italic = true;
            Ok(Some(children))
        }
        Inline::Strike(children) => {
            span.strikethrough = true;
            Ok(Some(children))
        }
        Inline::Underline(children) => {
            span.underline = Some(UnderlineStyle::Single);
            Ok(Some(children))
        }
        Inline::Highlight { color, content } => {
            span.highlight = Some(color.unwrap_or(DEFAULT_HIGHLIGHT_RGB));
            Ok(Some(content))
        }
        Inline::Color { rgb, content } => {
            span.color = Some(*rgb);
            Ok(Some(content))
        }
        Inline::Subscript(children) => {
            span.vertical_align = Some(VerticalAlign::Subscript);
            Ok(Some(children))
        }
        Inline::Superscript(children) => {
            span.vertical_align = Some(VerticalAlign::Superscript);
            Ok(Some(children))
        }
        Inline::Link { url, content } => {
            super::super::links::validate(url)?;
            span.hyperlink = Some(url.clone());
            Ok(Some(content))
        }
        _ => Ok(None),
    }
}

fn flatten(
    content: &[Inline],
    marks: &TextSpan,
    output: &mut Vec<InlineContent>,
) -> Result<(), String> {
    for inline in content {
        let mut span = marks.clone();
        if let Some(children) = apply_container_mark(inline, &mut span)? {
            flatten(children, &span, output)?;
            continue;
        }
        match inline {
            Inline::HardBreak => output.push(InlineContent::LineBreak),
            Inline::Math(latex) | Inline::DisplayMath(latex) => {
                output.extend(super::super::math::to_ir_spans(latex, &span));
            }
            inline => {
                span.text = match inline {
                    Inline::Text(value) => value.clone(),
                    Inline::SoftBreak => " ".into(),
                    Inline::Code(value) => {
                        span.font_name = Some("Courier New".into());
                        value.clone()
                    }
                    Inline::Image { alt, .. } => super::super::text::inline_text(alt, false),
                    Inline::Citation(index) => {
                        span.color = Some([0x25, 0x63, 0xEB]);
                        span.hyperlink = Some(format!("{CITATION_LINK_PREFIX}{index}"));
                        format!("[{index}]")
                    }
                    Inline::Task(value) => {
                        if *value {
                            "[x] ".into()
                        } else {
                            "[ ] ".into()
                        }
                    }
                    _ => return Err("Unexpected Markdown inline content".into()),
                };
                output.push(InlineContent::Text(span));
            }
        }
    }
    Ok(())
}

pub(super) fn paragraph(content: &[Inline], images: &Images) -> Result<Vec<Element>, String> {
    let mut output = Vec::new();
    let mut pending = Vec::new();
    segments(
        content,
        &TextSpan::default(),
        images,
        &mut pending,
        &mut output,
    )?;
    if !pending.is_empty() {
        output.push(super::ir::paragraph(pending));
    }
    Ok(output)
}

fn segments(
    content: &[Inline],
    marks: &TextSpan,
    images: &Images,
    pending: &mut Vec<InlineContent>,
    output: &mut Vec<Element>,
) -> Result<(), String> {
    for inline in content {
        let mut span = marks.clone();
        if let Some(children) = apply_container_mark(inline, &mut span)? {
            segments(children, &span, images, pending, output)?;
            continue;
        }
        match inline {
            Inline::Image { destination, alt } => {
                if !pending.is_empty() {
                    output.push(super::ir::paragraph(std::mem::take(pending)));
                }
                let mut element = super::ir::image(
                    destination,
                    super::super::text::inline_text(alt, false),
                    images,
                )?;
                if let Element::Image(image) = &mut element {
                    image.hyperlink = span.hyperlink;
                }
                output.push(element);
            }
            _ => flatten(std::slice::from_ref(inline), &span, pending)?,
        }
    }
    Ok(())
}

pub(super) fn image_elements(content: &[Inline], images: &Images) -> Result<Vec<Element>, String> {
    let mut elements = Vec::new();
    for inline in content {
        match inline {
            Inline::Image { destination, alt } => elements.push(super::ir::image(
                destination,
                super::super::text::inline_text(alt, false),
                images,
            )?),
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
            | Inline::Superscript(children)
            | Inline::Link {
                content: children, ..
            } => elements.extend(image_elements(children, images)?),
            _ => {}
        }
    }
    Ok(elements)
}
