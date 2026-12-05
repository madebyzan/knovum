use std::collections::BTreeMap;

use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::Value;
use tauri::AppHandle;

use super::CitationMode;
use crate::documents::generation::{
    document::{DocumentSource, NoteSource, RenderedImage},
    input::{DocumentFileSource, DocumentInput, PdfSource},
    DocumentFormat,
};
use crate::foundation::app_error::AppError;

/// Reads one resource as the document engine expects it: authorized files and
/// revision-pinned images, respecting the `Workspace` vs `Standalone` citation boundary.
pub(super) async fn load(
    app: &AppHandle,
    node_id: &str,
    payload: &Value,
    format: DocumentFormat,
    citation_mode: CitationMode,
    rendered_diagrams: BTreeMap<String, String>,
) -> Result<DocumentInput, AppError> {
    let kind = required(payload, "kind")?;
    let title = title(kind, payload)?;
    match kind {
        // A Note and a text block are the same editable content, presented differently.
        "markdown" | "note" | "text" => {
            editable(
                app,
                node_id,
                payload,
                format,
                citation_mode,
                title,
                rendered_diagrams,
            )
            .await
        }
        "website" => Ok(authored(title, super::super::capture::summary(payload)?)),
        "code" => listing(app, payload, title).await,
        "file" => file(app, node_id, payload, citation_mode, title).await,
        _ => Err(format!("A {kind} resource is not a document source").into()),
    }
}

/// A document the engine assembled from what the Space recorded, which points at no files of its
/// own: a capture's summary carries its pictures as addresses nobody imported.
fn authored(title: String, markdown: String) -> DocumentInput {
    DocumentInput::Markdown(DocumentSource {
        title,
        markdown,
        inline_citations: false,
        images: vec![],
        rendered_images: vec![],
    })
}

pub(super) fn standalone_file_markdown(
    payload: &Value,
    source_markdown: &str,
) -> Result<DocumentInput, AppError> {
    let doc_title = title("file", payload)?;
    Ok(authored(
        doc_title,
        crate::spaces::knowledge::grounding::prompt::strip_citation_markers(source_markdown),
    ))
}

/// A code resource is set as the listing it is: the characters of the file, fenced so that
/// nothing inside it can become markup.
async fn listing(
    app: &AppHandle,
    payload: &Value,
    title: String,
) -> Result<DocumentInput, AppError> {
    let file = load_managed_file(app, payload, String::new()).await?;
    let language = language(payload);
    let text = crate::foundation::blocking::run(move || {
        let bytes = crate::documents::generation::input::file::read_snapshot(
            &file,
            crate::documents::generation::MAX_AUTHORING_BYTES as u64,
        )?;
        String::from_utf8(bytes).map_err(|_| "This resource is not text".to_owned())
    })
    .await?;
    Ok(authored(title, fenced(&text, &language)))
}

/// The fence is longer than any run of backticks in the file, so the listing cannot end itself.
fn fenced(text: &str, language: &str) -> String {
    let mut longest = 0usize;
    let mut run = 0usize;
    for character in text.chars() {
        run = if character == '`' { run + 1 } else { 0 };
        longest = longest.max(run);
    }
    let fence = "`".repeat(longest.max(2) + 1);
    format!("{fence}{language}\n{text}\n{fence}\n")
}

/// The language the Space recognized, as an info string: a word, or nothing.
fn language(payload: &Value) -> String {
    payload
        .get("previewLanguage")
        .and_then(Value::as_str)
        .filter(|value| {
            !value.is_empty()
                && value.chars().all(|character| {
                    character.is_ascii_alphanumeric() || character == '+' || character == '-'
                })
        })
        .unwrap_or_default()
        .to_ascii_lowercase()
}

async fn editable(
    app: &AppHandle,
    node_id: &str,
    payload: &Value,
    format: DocumentFormat,
    citation_mode: CitationMode,
    title: String,
    rendered_diagrams: BTreeMap<String, String>,
) -> Result<DocumentInput, AppError> {
    let (markdown, inline_citations) = match required(payload, "kind")? {
        "markdown" => {
            let text = required(payload, "text")?;
            let pool = crate::spaces::db::pool(app).await?;
            let grounded = super::citations::load_grounded_source(pool, node_id).await?;
            match (grounded.as_ref(), citation_mode) {
                (Some(source), CitationMode::Workspace) => {
                    let (formatted, has_citations) =
                        crate::spaces::knowledge::grounding::prompt::retain_valid_citations(
                            text,
                            &source.citations,
                        );
                    (Some(formatted), has_citations)
                }
                (Some(_), CitationMode::Standalone) => (
                    Some(crate::spaces::knowledge::grounding::prompt::strip_citation_markers(text)),
                    false,
                ),
                (None, _) => (Some(text.to_owned()), false),
            }
        }
        _ => (None, false),
    };
    // Plain text carries image alternative text, so it never needs the bytes.
    let (images, rendered_images) = if matches!(format, DocumentFormat::Text) {
        (vec![], vec![])
    } else {
        let app = app.clone();
        let payload = payload.clone();
        let text = markdown.clone();
        let loaded_images = crate::foundation::blocking::run(move || {
            super::images::load(&app, &payload, text.as_deref())
        })
        .await?;
        let decoded_diagrams = decode_rendered_diagrams(rendered_diagrams)?;
        (loaded_images, decoded_diagrams)
    };
    Ok(match markdown {
        Some(markdown) => DocumentInput::Markdown(DocumentSource {
            title,
            markdown,
            inline_citations,
            images,
            rendered_images,
        }),
        None => DocumentInput::Note(NoteSource {
            title,
            content: payload
                .get("tiptapContent")
                .ok_or("Note document content is required")?
                .clone(),
            images,
            rendered_images,
        }),
    })
}

fn decode_rendered_diagrams(
    rendered_diagrams: BTreeMap<String, String>,
) -> Result<Vec<RenderedImage>, String> {
    if rendered_diagrams.len() > 200 {
        return Err("Document exceeds 200 rendered diagrams".into());
    }
    let mut output = Vec::with_capacity(rendered_diagrams.len());
    let mut total = 0usize;
    for (key, encoded) in rendered_diagrams {
        if !key.starts_with("mermaid:") || key.len() > 96 {
            return Err("Invalid rendered diagram key".into());
        }
        let bytes = STANDARD
            .decode(encoded.as_bytes())
            .map_err(|_| "Rendered diagram image encoding is invalid")?;
        if bytes.is_empty()
            || bytes.len() as u64 > crate::documents::generation::images::MAX_IMAGE_BYTES
        {
            return Err("Rendered diagram image size is outside the supported range".into());
        }
        total = total.saturating_add(bytes.len());
        if total > 64 * 1024 * 1024 {
            return Err("Rendered diagram images exceed 64 MiB".into());
        }
        output.push(RenderedImage {
            destination: key,
            bytes,
        });
    }
    Ok(output)
}

async fn file(
    app: &AppHandle,
    node_id: &str,
    payload: &Value,
    citation_mode: CitationMode,
    title: String,
) -> Result<DocumentInput, AppError> {
    if matches!(citation_mode, CitationMode::Standalone) {
        let pool = crate::spaces::db::pool(app).await?;
        if let Some(source_markdown) = super::citations::load_source_markdown(pool, node_id).await?
        {
            return Ok(authored(
                title,
                crate::spaces::knowledge::grounding::prompt::strip_citation_markers(
                    &source_markdown,
                ),
            ));
        }
    }
    let file = load_managed_file(app, payload, title).await?;
    if file
        .path
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
    {
        return Ok(DocumentInput::Pdf(PdfSource { file }));
    }
    Ok(DocumentInput::File(file))
}

/// The managed file behind a resource, authorized and pinned to the revision it was published at.
async fn load_managed_file(
    app: &AppHandle,
    payload: &Value,
    title: String,
) -> Result<DocumentFileSource, AppError> {
    let path = required(payload, "assetPath")?.to_owned();
    let source_revision = required(payload, "sourceRevision")?.to_owned();
    let app = app.clone();
    let authorized = crate::foundation::blocking::run(move || {
        if std::fs::symlink_metadata(&path)
            .map_err(|error| error.to_string())?
            .file_type()
            .is_symlink()
        {
            return Err("Document source must not be a symbolic link".to_owned());
        }
        crate::spaces::assets::authorize_spaces_asset(&app, std::path::Path::new(&path))
    })
    .await?;
    Ok(DocumentFileSource {
        title,
        path: authorized,
        source_revision,
    })
}

/// A file resource keeps its own name as its display title, which would read as
/// a heading inside the document, so the extension is dropped from it.
fn title(kind: &str, payload: &Value) -> Result<String, String> {
    let title = required(payload, "title")?;
    if kind == "file" && payload.get("fileName").and_then(Value::as_str) == Some(title) {
        return std::path::Path::new(title)
            .file_stem()
            .and_then(std::ffi::OsStr::to_str)
            .map(str::to_owned)
            .ok_or_else(|| "Document source filename is invalid".into());
    }
    Ok(title.into())
}

fn required<'a>(payload: &'a Value, field: &str) -> Result<&'a str, String> {
    payload
        .get(field)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("Document source {field} is required"))
}
