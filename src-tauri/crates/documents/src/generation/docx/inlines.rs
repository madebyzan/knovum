use docx_rs::{
    AlignmentType, BreakType, Hyperlink, HyperlinkType, Paragraph, Pic, Run, VertAlignType,
};

use super::super::{
    document::{Inline, CITATION_LINK_PREFIX, DEFAULT_HIGHLIGHT_RGB},
    images::Images,
    math::{self, MathScript},
};

#[derive(Clone, Copy)]
enum ScriptKind {
    Sub,
    Super,
}

#[derive(Clone, Copy, Default)]
struct Marks {
    bold: bool,
    italic: bool,
    strike: bool,
    underline: bool,
    color: Option<[u8; 3]>,
    highlight: Option<[u8; 3]>,
    script: Option<ScriptKind>,
}

pub(super) fn paragraph(content: &[Inline], images: &Images) -> Result<Paragraph, String> {
    append(Paragraph::new(), content, Marks::default(), images)
}

pub(super) fn header_paragraph(content: &[Inline], images: &Images) -> Result<Paragraph, String> {
    append(
        Paragraph::new(),
        content,
        Marks {
            bold: true,
            ..Marks::default()
        },
        images,
    )
}

fn child_marks(inline: &Inline, marks: Marks) -> Option<(&[Inline], Marks)> {
    match inline {
        Inline::Strong(children) => Some((
            children,
            Marks {
                bold: true,
                ..marks
            },
        )),
        Inline::Emphasis(children) => Some((
            children,
            Marks {
                italic: true,
                ..marks
            },
        )),
        Inline::Strike(children) => Some((
            children,
            Marks {
                strike: true,
                ..marks
            },
        )),
        Inline::Underline(children) => Some((
            children,
            Marks {
                underline: true,
                ..marks
            },
        )),
        Inline::Highlight { color, content } => Some((
            content,
            Marks {
                highlight: Some(color.unwrap_or(DEFAULT_HIGHLIGHT_RGB)),
                ..marks
            },
        )),
        Inline::Color { rgb, content } => Some((
            content,
            Marks {
                color: Some(*rgb),
                ..marks
            },
        )),
        Inline::Subscript(children) => Some((
            children,
            Marks {
                script: Some(ScriptKind::Sub),
                ..marks
            },
        )),
        Inline::Superscript(children) => Some((
            children,
            Marks {
                script: Some(ScriptKind::Super),
                ..marks
            },
        )),
        _ => None,
    }
}

fn append(
    mut paragraph: Paragraph,
    content: &[Inline],
    marks: Marks,
    images: &Images,
) -> Result<Paragraph, String> {
    for inline in content {
        if let Some((children, next_marks)) = child_marks(inline, marks) {
            paragraph = append(paragraph, children, next_marks, images)?;
            continue;
        }
        match inline {
            Inline::Link { url, content } => {
                super::super::links::validate(url)?;
                let mut link = Hyperlink::new(url, HyperlinkType::External);
                for run in runs(content, marks, images)? {
                    link = link.add_run(run.color("0563C1").underline("single"));
                }
                paragraph = paragraph.add_hyperlink(link);
            }
            Inline::Citation(index) => {
                let url = format!("{CITATION_LINK_PREFIX}{index}");
                let run = Run::new()
                    .add_text(format!("{index}"))
                    .color("2563EB")
                    .size(16);
                let link = Hyperlink::new(url, HyperlinkType::External).add_run(run);
                paragraph = paragraph.add_hyperlink(link);
            }
            Inline::Math(latex) | Inline::DisplayMath(latex) => {
                for run in math_runs(latex, marks) {
                    paragraph = paragraph.add_run(run);
                }
            }
            inline => paragraph = paragraph.add_run(leaf(inline, marks, images)?),
        }
    }
    Ok(paragraph)
}

fn runs(content: &[Inline], marks: Marks, images: &Images) -> Result<Vec<Run>, String> {
    let mut output = Vec::new();
    for inline in content {
        if let Some((children, next_marks)) = child_marks(inline, marks) {
            output.extend(runs(children, next_marks, images)?);
        } else if let Inline::Math(latex) | Inline::DisplayMath(latex) = inline {
            output.extend(math_runs(latex, marks));
        } else {
            output.push(leaf(inline, marks, images)?);
        }
    }
    Ok(output)
}

fn leaf(inline: &Inline, marks: Marks, images: &Images) -> Result<Run, String> {
    let run = match inline {
        Inline::Text(text) => text_run(text),
        Inline::Code(text) => text_run(text).style("KnovumCode"),
        Inline::Task(checked) => Run::new().add_text(if *checked { "[x] " } else { "[ ] " }),
        Inline::SoftBreak => Run::new().add_text(" "),
        Inline::HardBreak => Run::new().add_break(BreakType::TextWrapping),
        Inline::Image { destination, .. } => {
            let image = images.get(destination)?;
            let (width, height) = super::image_layout::pixel_size(image.width, image.height);
            let pic = Pic::new_with_dimensions(
                images.clone_bytes(destination)?,
                image.width,
                image.height,
            )
            .size(width as u32, height as u32);
            Run::new().add_image(pic)
        }
        _ => return Err("Unexpected nested inline in DOCX export".into()),
    };
    Ok(apply_marks(run, marks))
}

fn apply_marks(mut run: Run, marks: Marks) -> Run {
    if marks.bold {
        run = run.bold();
    }
    if marks.italic {
        run = run.italic();
    }
    if marks.strike {
        run = run.strike();
    }
    if marks.underline {
        run = run.underline("single");
    }
    if let Some([r, g, b]) = marks.color {
        run = run.color(format!("{r:02X}{g:02X}{b:02X}"));
    }
    if let Some(rgb) = marks.highlight {
        run = run.highlight(word_highlight_name(rgb));
    }
    if let Some(script) = marks.script {
        run.run_property = run.run_property.vert_align(match script {
            ScriptKind::Sub => VertAlignType::SubScript,
            ScriptKind::Super => VertAlignType::SuperScript,
        });
    }
    run
}

/// Maps an RGB highlight color to the closest standard OOXML `<w:highlight>` color name.
fn word_highlight_name(rgb: [u8; 3]) -> &'static str {
    const PALETTE: [(&str, [u8; 3]); 7] = [
        ("yellow", [0xFE, 0xF0, 0x8A]),
        ("green", [0xBB, 0xF7, 0xD0]),
        ("cyan", [0xBF, 0xDB, 0xFE]),
        ("magenta", [0xFB, 0xCF, 0xE8]),
        ("red", [0xFE, 0xCA, 0xCA]),
        ("lightGray", [0xE5, 0xE7, 0xEB]),
        ("blue", [0x93, 0xC5, 0xFD]),
    ];
    PALETTE
        .iter()
        .min_by_key(|(_, candidate)| {
            let dr = i32::from(rgb[0]) - i32::from(candidate[0]);
            let dg = i32::from(rgb[1]) - i32::from(candidate[1]);
            let db = i32::from(rgb[2]) - i32::from(candidate[2]);
            dr * dr + dg * dg + db * db
        })
        .map_or("yellow", |(name, _)| *name)
}

pub(super) fn text_run(text: &str) -> Run {
    let mut run = Run::new();
    let mut buffer = String::new();
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    for c in normalized.chars() {
        if matches!(c, '\n' | '\t') {
            run = run.add_text(std::mem::take(&mut buffer));
            run = if c == '\n' {
                run.add_break(BreakType::TextWrapping)
            } else {
                run.add_tab()
            };
        } else {
            buffer.push(c);
        }
    }
    run.add_text(buffer)
}

pub(super) fn math_block_paragraph(latex: &str) -> Paragraph {
    let mut paragraph = Paragraph::new().align(AlignmentType::Center);
    for run in math_runs(latex, Marks::default()) {
        paragraph = paragraph.add_run(run);
    }
    paragraph
}

fn math_runs(latex: &str, marks: Marks) -> Vec<Run> {
    math::to_runs(latex)
        .into_iter()
        .map(|part| {
            let mut run_marks = Marks {
                bold: marks.bold || part.bold,
                italic: marks.italic || part.italic,
                ..marks
            };
            if let Some(script) = part.script {
                run_marks.script = Some(match script {
                    MathScript::Subscript => ScriptKind::Sub,
                    MathScript::Superscript => ScriptKind::Super,
                });
            }
            apply_marks(text_run(&part.text), run_marks)
        })
        .collect()
}

pub(super) fn code_paragraph(text: &str) -> Paragraph {
    Paragraph::new().add_run(text_run(text.strip_suffix('\n').unwrap_or(text)).style("KnovumCode"))
}
