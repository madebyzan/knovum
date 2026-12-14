use std::collections::HashSet;

use serde_json::Value;
use sqlx::{Row, SqlitePool};

use super::{output_format_for_source, tiptap_markdown::tiptap_doc_to_markdown};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::RenderDocumentFormat,
        db,
        enrichment::recognized_text::{self, RecognizedTextReading, RECOGNIZED_TEXT_ROLE},
    },
};

/// Canonical extracted representation of a translatable Space node, carrying both structured
/// Markdown and explicit preservation warnings for non-translatable or unextracted regions.
#[derive(Clone, Debug)]
pub(crate) struct ExtractedTranslationSource {
    pub output_format: Option<RenderDocumentFormat>,
    pub title: String,
    pub markdown: String,
    pub inherited_citations: Value,
    pub warnings: Vec<String>,
}

pub(crate) async fn load_node_source(
    pool: &SqlitePool,
    space_id: &str,
    node_id: &str,
) -> Result<ExtractedTranslationSource, AppError> {
    let row = sqlx::query(
        "SELECT kind, data FROM spaces_nodes WHERE space_id=$1 AND id=$2 AND deleted_at IS NULL",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?
    .ok_or_else(|| AppError::invalid("Source document node was not found in this Space"))?;

    let kind: String = row.try_get("kind").map_err(db::sql_error)?;
    let raw_payload: String = row.try_get("data").map_err(db::sql_error)?;
    let payload: Value = serde_json::from_str(&raw_payload).map_err(db::json_error)?;
    let inherited_citations = load_inherited_citations(pool, node_id).await?;
    let (recognized_readings, source_chunks) = if kind == "file" {
        let readings = recognized_text::readings(pool, space_id, node_id)
            .await
            .map_err(AppError::from)?;
        let chunks = load_file_source_chunks(pool, space_id, node_id).await?;
        (readings, chunks)
    } else {
        (Vec::new(), Vec::new())
    };
    extract_from_payload(
        &kind,
        &payload,
        inherited_citations,
        &recognized_readings,
        &source_chunks,
    )
}

pub(crate) fn extract_from_payload(
    kind: &str,
    payload: &Value,
    inherited_citations: Value,
    recognized_readings: &[RecognizedTextReading],
    source_chunks: &[String],
) -> Result<ExtractedTranslationSource, AppError> {
    let title = payload
        .get("title")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("Document")
        .to_owned();
    let mut warnings = Vec::new();
    let markdown = match kind {
        "markdown" => extract_markdown(payload)?,
        "note" | "text" => extract_tiptap_or_plain(payload)?,
        "website" => extract_website(payload)?,
        "file" => extract_file(payload, recognized_readings, source_chunks, &mut warnings)?,
        "object" => extract_object(payload)?,
        other => {
            return Err(AppError::invalid(format!(
                "Node kind `{other}` cannot be translated as a document"
            )));
        }
    };
    if markdown.trim().is_empty() {
        return Err(AppError::invalid(
            "Source document has no translatable text content yet",
        ));
    }
    Ok(ExtractedTranslationSource {
        output_format: output_format_for_source(kind, payload),
        title,
        markdown,
        inherited_citations,
        warnings,
    })
}

async fn load_inherited_citations(pool: &SqlitePool, node_id: &str) -> Result<Value, AppError> {
    let raw: Option<String> = sqlx::query_scalar(
        "SELECT g.citations \
         FROM spaces_knowledge_derivations d \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE d.output_node_id=$1 AND d.status='completed' \
         ORDER BY d.completed_at DESC LIMIT 1",
    )
    .bind(node_id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?;
    match raw {
        Some(encoded) => serde_json::from_str(&encoded).map_err(|err| db::json_error(err).into()),
        None => Ok(Value::Array(Vec::new())),
    }
}

async fn load_file_source_chunks(
    pool: &SqlitePool,
    space_id: &str,
    node_id: &str,
) -> Result<Vec<String>, AppError> {
    let rows: Vec<String> = sqlx::query_scalar(
        "SELECT c.text \
         FROM spaces_knowledge_chunks c \
         JOIN spaces_nodes n ON n.id=c.node_id AND n.space_id=c.space_id \
         WHERE c.space_id=$1 AND c.node_id=$2 AND n.deleted_at IS NULL AND c.origin='source' \
           AND COALESCE(json_extract(c.metadata,'$.role'),'') <> $3 \
           AND c.source_revision=json_extract(n.data,'$.sourceRevision') \
         ORDER BY c.rowid",
    )
    .bind(space_id)
    .bind(node_id)
    .bind(RECOGNIZED_TEXT_ROLE)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    Ok(rows
        .into_iter()
        .map(|chunk| chunk.trim().to_owned())
        .filter(|chunk| !chunk.is_empty())
        .collect())
}

fn extract_markdown(payload: &Value) -> Result<String, AppError> {
    let text = payload
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim();
    if text.is_empty() {
        return Err(AppError::invalid("Markdown document is empty"));
    }
    Ok(text.to_owned())
}

fn extract_tiptap_or_plain(payload: &Value) -> Result<String, AppError> {
    if let Some(doc) = payload.get("tiptapContent") {
        let rendered = tiptap_doc_to_markdown(doc);
        if !rendered.trim().is_empty() {
            return Ok(rendered);
        }
    }
    let plain = payload
        .get("plainText")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim();
    if plain.is_empty() {
        return Err(AppError::invalid("Note document is empty"));
    }
    Ok(plain.to_owned())
}

fn extract_website(payload: &Value) -> Result<String, AppError> {
    let mut parts = Vec::new();
    if let Some(url) = payload
        .get("url")
        .and_then(Value::as_str)
        .filter(|v| !v.trim().is_empty())
    {
        parts.push(format!("> Source: {url}"));
    }
    if let Some(sections) = payload.get("websiteSections").and_then(Value::as_array) {
        for section in sections {
            let heading = section
                .get("heading")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or_default();
            let text = section
                .get("text")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or_default();
            if !heading.is_empty() {
                parts.push(format!("## {heading}"));
            }
            if !text.is_empty() {
                parts.push(text.to_owned());
            }
        }
    }
    if parts.len() <= 1 {
        let preview = payload
            .get("contentPreview")
            .or_else(|| payload.get("description"))
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or_default();
        if !preview.is_empty() {
            parts.push(preview.to_owned());
        }
    }
    if parts.is_empty() {
        return Err(AppError::invalid("Website node has no extracted text"));
    }
    Ok(parts.join("\n\n"))
}

fn extract_file(
    payload: &Value,
    recognized_readings: &[RecognizedTextReading],
    source_chunks: &[String],
    warnings: &mut Vec<String>,
) -> Result<String, AppError> {
    let mut parts: Vec<String> = Vec::new();
    if let Some(extracted) = payload
        .get("extractedText")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        parts.push(extracted.to_owned());
    } else if !source_chunks.is_empty() {
        parts.push(source_chunks.join("\n\n"));
    } else if let Some(preview) = payload
        .get("previewText")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        parts.push(preview.to_owned());
    }

    let recognized_ids: HashSet<&str> = recognized_readings
        .iter()
        .filter(|reading| !reading.text.trim().is_empty())
        .filter_map(|reading| reading.resource_id.as_deref())
        .collect();

    collect_coverage_warnings(payload, &recognized_ids, warnings);

    let ocr_blocks: Vec<&str> = recognized_readings
        .iter()
        .map(|reading| reading.text.trim())
        .filter(|text| !text.is_empty())
        .collect();
    if !ocr_blocks.is_empty() {
        parts.push(ocr_blocks.join("\n\n"));
    }

    if parts.is_empty() {
        return Err(AppError::invalid(
            "File has no extracted text yet; wait for document parsing or run OCR first",
        ));
    }
    Ok(parts.join("\n\n"))
}

/// Inspects the canonical `documentCoverage` contract (`sourceRevision`, `occurrences`)
/// shared with `spaces::enrichment::jobs::recognition_source` to report genuinely unrecognized
/// scanned PDF pages and embedded non-text figures.
fn collect_coverage_warnings(
    payload: &Value,
    recognized_ids: &HashSet<&str>,
    warnings: &mut Vec<String>,
) {
    let Some(coverage) = payload.get("documentCoverage") else {
        return;
    };
    if coverage.get("sourceRevision") != payload.get("sourceRevision") {
        return;
    }
    let Some(occurrences) = coverage.get("occurrences").and_then(Value::as_array) else {
        return;
    };

    let mut seen_pdf = HashSet::new();
    let mut missing_pdf_pages = 0usize;
    let mut seen_figures = HashSet::new();
    for occurrence in occurrences {
        let Some(resource_id) = occurrence.get("resourceId").and_then(Value::as_str) else {
            continue;
        };
        let is_pdf_page = occurrence
            .get("location")
            .and_then(|loc| loc.get("kind"))
            .and_then(Value::as_str)
            == Some("pdf");
        if is_pdf_page {
            if seen_pdf.insert(resource_id) && !recognized_ids.contains(resource_id) {
                missing_pdf_pages += 1;
            }
        } else {
            seen_figures.insert(resource_id);
        }
    }

    if missing_pdf_pages > 0 {
        warnings.push(format!(
            "{missing_pdf_pages} scanned PDF page(s) have not run text recognition yet and were not included."
        ));
    }
    if !seen_figures.is_empty() {
        warnings.push(format!(
            "{} embedded figure/image region(s) remain in the original source document.",
            seen_figures.len()
        ));
    }
}

fn extract_object(payload: &Value) -> Result<String, AppError> {
    let summary = payload
        .get("summary")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default();
    if summary.is_empty() {
        return Err(AppError::invalid(
            "Knowledge object has no summary to translate",
        ));
    }
    Ok(summary.to_owned())
}
