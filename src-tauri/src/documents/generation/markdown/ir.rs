use office_oxide::ir::{
    CodeBlock, DocumentIR, Element, Heading, Image, ImageFormat, List, ListItem, Metadata,
    Paragraph, ParagraphAlignment, Section, Table, TableCell, TableRow, TextBox,
};

use super::super::{
    document::{Alignment, Block, CellTone, Document},
    images::Images,
};

pub(crate) fn translate(document: &Document, images: &Images) -> Result<DocumentIR, String> {
    Ok(DocumentIR {
        metadata: Metadata {
            title: Some(document.title.clone()),
            author: Some("Knovum".into()),
            ..Default::default()
        },
        sections: vec![Section {
            elements: blocks(&document.blocks, images)?,
            ..Default::default()
        }],
    })
}

pub(super) fn blocks(content: &[Block], images: &Images) -> Result<Vec<Element>, String> {
    let mut elements = Vec::new();
    for block in content {
        match block {
            Block::Paragraph(value) => {
                elements.extend(super::ir_inlines::paragraph(value, images)?)
            }
            Block::Heading { level, content } => {
                elements.push(Element::Heading(Heading {
                    level: *level,
                    content: super::ir_inlines::text(content)?,
                    ..Default::default()
                }));
                elements.extend(super::ir_inlines::image_elements(content, images)?);
            }
            Block::Code { language, text } => elements.push(Element::CodeBlock(CodeBlock {
                language: Some(language.clone()),
                content: text.clone(),
            })),
            Block::Quote(value) => elements.push(Element::TextBox(TextBox {
                content: blocks(value, images)?,
                ..Default::default()
            })),
            Block::Callout {
                kind,
                blocks: value,
            } => {
                let mut content = Vec::with_capacity(value.len() + 1);
                content.push(Element::Paragraph(Paragraph {
                    content: vec![office_oxide::ir::InlineContent::Text(
                        office_oxide::ir::TextSpan {
                            text: kind.label().into(),
                            bold: true,
                            ..Default::default()
                        },
                    )],
                    ..Default::default()
                }));
                content.extend(blocks(value, images)?);
                elements.push(Element::TextBox(TextBox {
                    content,
                    ..Default::default()
                }));
            }
            Block::Toggle {
                summary,
                blocks: value,
            } => {
                let mut content = Vec::with_capacity(value.len() + 1);
                content.push(Element::Paragraph(Paragraph {
                    content: vec![office_oxide::ir::InlineContent::Text(
                        office_oxide::ir::TextSpan {
                            text: format!("▸ {summary}"),
                            bold: true,
                            ..Default::default()
                        },
                    )],
                    ..Default::default()
                }));
                content.extend(blocks(value, images)?);
                elements.push(Element::TextBox(TextBox {
                    content,
                    ..Default::default()
                }));
            }
            Block::Toc(entries) => {
                if !entries.is_empty() {
                    let items = entries
                        .iter()
                        .map(|entry| {
                            let indent = "  ".repeat(usize::from(entry.level.saturating_sub(1)));
                            ListItem {
                                content: vec![paragraph(vec![
                                    office_oxide::ir::InlineContent::Text(
                                        office_oxide::ir::TextSpan::plain(format!(
                                            "{indent}{}",
                                            entry.text
                                        )),
                                    ),
                                ])],
                                ..Default::default()
                            }
                        })
                        .collect();
                    elements.push(Element::List(List {
                        ordered: false,
                        start_number: None,
                        items,
                        ..Default::default()
                    }));
                }
            }
            Block::Rule => elements.push(Element::ThematicBreak),
            Block::List { start, items } => elements.push(Element::List(List {
                ordered: start.is_some(),
                start_number: start
                    .map(u32::try_from)
                    .transpose()
                    .map_err(|_| "Document list start exceeds numbering range")?,
                items: items
                    .iter()
                    .map(|item| {
                        Ok(ListItem {
                            content: blocks(item, images)?,
                            ..Default::default()
                        })
                    })
                    .collect::<Result<_, String>>()?,
                ..Default::default()
            })),
            Block::Table(value) => {
                let mut rows = Vec::new();
                for (index, row) in std::iter::once(&value.header)
                    .chain(&value.rows)
                    .enumerate()
                {
                    let mut cells = Vec::new();
                    for (cell, column_align) in row.iter().zip(&value.alignments) {
                        let alignment = match cell.effective_alignment(*column_align) {
                            Alignment::Left => ParagraphAlignment::Left,
                            Alignment::Center => ParagraphAlignment::Center,
                            Alignment::Right => ParagraphAlignment::Right,
                        };
                        cells.push(TableCell {
                            content: super::ir_inlines::paragraph(&cell.content, images)?,
                            col_span: 1,
                            row_span: 1,
                            background_color: cell.tone.map(CellTone::rgb),
                            text_align: Some(alignment),
                            ..Default::default()
                        });
                    }
                    rows.push(TableRow {
                        cells,
                        is_header: index == 0,
                        height_twips: None,
                        height_rule: None,
                        allow_break: true,
                        repeat_as_header: index == 0,
                    });
                }
                elements.push(Element::Table(Table {
                    rows,
                    ..Default::default()
                }));
            }
            Block::Math(latex) => {
                elements.push(Element::Paragraph(Paragraph {
                    content: super::super::math::to_ir_spans(
                        latex,
                        &office_oxide::ir::TextSpan::default(),
                    ),
                    alignment: Some(ParagraphAlignment::Center),
                    ..Default::default()
                }));
            }
        }
    }
    Ok(elements)
}

pub(super) fn image(destination: &str, alt: String, images: &Images) -> Result<Element, String> {
    let image = images.get(destination)?;
    Ok(Element::Image(Image {
        data: Some(images.clone_bytes(destination)?),
        format: Some(ImageFormat::Png),
        alt_text: Some(alt),
        pixel_width: Some(image.width),
        pixel_height: Some(image.height),
        ..Default::default()
    }))
}

pub(super) fn paragraph(content: Vec<office_oxide::ir::InlineContent>) -> Element {
    Element::Paragraph(Paragraph {
        content,
        ..Default::default()
    })
}
