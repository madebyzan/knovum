pub(crate) mod capture_webpage;
pub(crate) mod create;
pub(crate) mod delete;
mod markdown;
pub(crate) mod move_space;
mod note;
mod text_edits;
pub(crate) mod update;
mod update_body;

pub(in crate::spaces) use note::tiptap_document;

use std::collections::HashSet;

use sqlx::{Sqlite, Transaction};

use crate::foundation::app_error::AppError;

pub(super) const MAX_TITLE_UTF16: usize = 512;
pub(super) const MAX_CONTENT_UTF16: usize = 4 * 1024 * 1024;
pub(super) const MEDIA_LINEAGE: &str =
    "Embedded generated or existing Space media into this Markdown document";
pub(super) const CITATION_LINEAGE: &str = "Cited indexed Space passages in this Markdown document";

pub(super) fn validate_text<'a>(
    action: &str,
    raw: &'a str,
    key: &str,
    max_utf16: usize,
) -> Result<&'a str, AppError> {
    let value = raw.trim();
    if value.is_empty() {
        return Err(AppError::invalid(format!("{action} requires {key}")));
    }
    if value.encode_utf16().count() > max_utf16 {
        return Err(AppError::invalid(format!(
            "{action} {key} exceeds its limit"
        )));
    }
    Ok(value)
}

pub(super) fn combined_sources(cited: &[String], embedded: &[String]) -> Vec<String> {
    let mut seen = HashSet::with_capacity(cited.len() + embedded.len());
    let mut combined = Vec::with_capacity(cited.len() + embedded.len());
    for source_id in cited.iter().chain(embedded.iter()) {
        if seen.insert(source_id.as_str()) {
            combined.push(source_id.clone());
        }
    }
    combined
}

pub(super) async fn link_derives_from(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    node_id: &str,
    embedded_node_ids: &[String],
    cited_node_ids: &[String],
    now: i64,
) -> Result<(), AppError> {
    if embedded_node_ids.is_empty() && cited_node_ids.is_empty() {
        return Ok(());
    }
    let existing: Vec<String> = sqlx::query_scalar(
        "SELECT target_id FROM spaces_relations \
         WHERE space_id=$1 AND source_id=$2 AND kind='derives-from' AND status<>'invalidated'",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(crate::spaces::db::sql_error)?;
    let mut linked: HashSet<String> = existing.into_iter().collect();
    for source_id in embedded_node_ids {
        if source_id != node_id && linked.insert(source_id.clone()) {
            crate::spaces::derivation::relations::derives_from(
                tx,
                space_id,
                node_id,
                source_id,
                MEDIA_LINEAGE,
                now,
            )
            .await?;
        }
    }
    for source_id in cited_node_ids {
        if source_id != node_id && linked.insert(source_id.clone()) {
            crate::spaces::derivation::relations::derives_from(
                tx,
                space_id,
                node_id,
                source_id,
                CITATION_LINEAGE,
                now,
            )
            .await?;
        }
    }
    Ok(())
}
