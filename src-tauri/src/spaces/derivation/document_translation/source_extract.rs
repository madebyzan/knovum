use serde_json::Value;
use sqlx::{Row, SqlitePool};

use super::tiptap_markdown::tiptap_doc_to_markdown;
use crate::foundation::app_error::AppError;
use crate::spaces::db;

/// Canonical extracted representation of a translatable Space node, carrying both structured
/// Markdown and explicit preservation warnings for non-translatable or unextracted regions.
#[derive(Clone, Debug)]
pub(crate) struct ExtractedTranslationSource {
    pub kind: String,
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
    let raw_data: String = row.try_get("data").map_err(db::sql_error)?;
    let data: Value = serde_json::from_str(&raw_data).map_err(db::json_error)?;
    let inherited_citations = load_inherited_citations(pool, node_id).await?;
    extract_from_payload(&kind, &data, inherited_citations)
}

pub(crate) fn extract_from_payload(
    kind: &str,
    data: &Value,
    inherited_citations: Value,
) -> Result<ExtractedTranslationSource, AppError> {
    let title = data
        .get("title")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("Document")
        .to_owned();
    let mut warnings = Vec::new();
    let markdown = match kind {
        "markdown" => extract_markdown(data)?,
        "note" | "text" => extract_tiptap_or_plain(data)?,
        "website" => extract_website(data)?,
        "file" => extract_file(data, &mut warnings)?,
        "object" => extract_object(data)?,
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
        kind: kind.to_owned(),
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

fn extract_markdown(data: &Value) -> Result<String, AppError> {
    let text = data
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim();
    if text.is_empty() {
        return Err(AppError::invalid("Markdown document is empty"));
    }
    Ok(text.to_owned())
}

fn extract_tiptap_or_plain(data: &Value) -> Result<String, AppError> {
    if let Some(doc) = data.get("tiptapContent") {
        let rendered = tiptap_doc_to_markdown(doc);
        if !rendered.trim().is_empty() {
            return Ok(rendered);
        }
    }
    let plain = data
        .get("plainText")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim();
    if plain.is_empty() {
        return Err(AppError::invalid("Note document is empty"));
    }
    Ok(plain.to_owned())
}

fn extract_website(data: &Value) -> Result<String, AppError> {
    let mut parts = Vec::new();
    if let Some(url) = data
        .get("url")
        .and_then(Value::as_str)
        .filter(|v| !v.trim().is_empty())
    {
        parts.push(format!("> Source: {url}"));
    }
    if let Some(sections) = data.get("websiteSections").and_then(Value::as_array) {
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
        let preview = data
            .get("contentPreview")
            .or_else(|| data.get("description"))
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

fn extract_file(data: &Value, warnings: &mut Vec<String>) -> Result<String, AppError> {
    let mut body = data
        .get("extractedText")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .or_else(|| {
            data.get("previewText")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
        })
        .unwrap_or_default()
        .to_owned();

    if let Some(coverage) = data.get("documentCoverage") {
        let missing_ocr = coverage
            .get("pagesRequiringRecognition")
            .and_then(Value::as_array)
            .map(|items| items.len())
            .unwrap_or(0);
        let has_ocr = data
            .get("textRecognition")
            .and_then(|value| value.get("text"))
            .and_then(Value::as_str)
            .is_some_and(|value| !value.trim().is_empty());
        if missing_ocr > 0 && !has_ocr {
            warnings.push(format!(
                "{missing_ocr} scanned page(s) require text recognition and were not included in extracted text."
            ));
        }
        let resource_count = coverage
            .get("resources")
            .and_then(Value::as_array)
            .map(|items| items.len())
            .unwrap_or(0);
        if resource_count > 0 {
            warnings.push(format!(
                "{resource_count} embedded figure/image region(s) remain in the original source document."
            ));
        }
    }

    if body.is_empty() {
        if let Some(ocr_text) = data
            .get("textRecognition")
            .and_then(|value| value.get("text"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            body = ocr_text.to_owned();
        }
    }

    if body.is_empty() {
        return Err(AppError::invalid(
            "File has no extracted text yet; wait for document parsing or run OCR first",
        ));
    }
    Ok(body)
}

fn extract_object(data: &Value) -> Result<String, AppError> {
    let summary = data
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
