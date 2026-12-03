use serde_json::Value;
use sqlx::{Row, SqlitePool};

use crate::spaces::db;

pub(crate) struct GroundedDocumentSource {
    pub(crate) citations: Value,
    pub(crate) execution_source: Value,
}

/// Loads the stored grounded derivation metadata for `node_id` when it was produced as a completed
/// grounded document.
pub(crate) async fn load_grounded_source(
    pool: &SqlitePool,
    node_id: &str,
) -> Result<Option<GroundedDocumentSource>, String> {
    let row = sqlx::query(
        "SELECT g.citations, g.execution_source \
         FROM spaces_knowledge_derivations d \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE d.output_node_id=$1 AND d.status='completed' LIMIT 1",
    )
    .bind(node_id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?;
    let Some(row) = row else {
        return Ok(None);
    };
    let raw_citations: String = row.try_get("citations").map_err(db::sql_error)?;
    let raw_execution_source: String = row.try_get("execution_source").map_err(db::sql_error)?;
    Ok(Some(GroundedDocumentSource {
        citations: serde_json::from_str(&raw_citations).map_err(db::json_error)?,
        execution_source: serde_json::from_str(&raw_execution_source).map_err(db::json_error)?,
    }))
}

/// Loads the canonical source Markdown of a grounded generated `file` node so external export can
/// re-render a citation-free standalone document in one query instead of copying workspace citation links.
pub(in crate::spaces::assets::export) async fn load_source_markdown(
    pool: &SqlitePool,
    node_id: &str,
) -> Result<Option<String>, String> {
    let source_markdown: Option<String> = sqlx::query_scalar(
        "SELECT g.source_markdown FROM spaces_knowledge_derivations d \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE d.output_node_id=$1 AND d.status='completed' AND g.source_markdown IS NOT NULL \
         LIMIT 1",
    )
    .bind(node_id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?;
    Ok(source_markdown)
}
