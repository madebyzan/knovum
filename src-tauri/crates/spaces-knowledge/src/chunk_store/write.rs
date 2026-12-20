use serde_json::Value;
use sqlx::{Row, Sqlite, Transaction};
use uuid::Uuid;

use super::super::indexing::KnowledgeChunkInput;
use knovum_spaces_db as db;

pub(super) async fn expected_revision(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    node_id: &str,
    origin: &str,
) -> Result<String, String> {
    let (key, path) = match origin {
        "derived" => ("knowledgeRevision", "$.knowledgeRevision"),
        "source" | "media" => ("sourceRevision", "$.sourceRevision"),
        _ => return Err("Only supplemental knowledge origins can be replaced explicitly".into()),
    };
    let row = sqlx::query(
        "SELECT json_extract(data, $3) AS revision FROM spaces_nodes \
         WHERE id=$1 AND space_id=$2 AND deleted_at IS NULL LIMIT 1",
    )
    .bind(node_id)
    .bind(space_id)
    .bind(path)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?
    .ok_or_else(|| "Knowledge chunk node is unavailable in this Space".to_string())?;
    row.try_get::<Option<String>, _>("revision")
        .map_err(db::sql_error)?
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| format!("Knowledge {origin} chunks require node {key}"))
}

pub(super) async fn insert(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    node_id: &str,
    origin: &str,
    chunk: &KnowledgeChunkInput,
    now: i64,
) -> Result<(), String> {
    let source_revision = chunk
        .locator
        .get("sourceRevision")
        .and_then(Value::as_str)
        .ok_or_else(|| "Knowledge chunk locator is missing sourceRevision".to_owned())?;
    let empty_metadata = Value::Object(Default::default());
    let metadata = chunk.metadata.as_ref().unwrap_or(&empty_metadata);
    sqlx::query(
        r#"INSERT INTO spaces_knowledge_chunks(
             id, space_id, node_id, origin, kind, source_revision, text, locator, metadata,
             created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)"#,
    )
    .bind(Uuid::new_v4().to_string())
    .bind(space_id)
    .bind(node_id)
    .bind(origin)
    .bind(&chunk.kind)
    .bind(source_revision)
    .bind(chunk.text.trim())
    .bind(sqlx::types::Json(&chunk.locator))
    .bind(sqlx::types::Json(metadata))
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(())
}

pub(super) async fn update_metadata(
    tx: &mut Transaction<'_, Sqlite>,
    chunk_id: &str,
    metadata: &Value,
    now: i64,
) -> Result<(), String> {
    sqlx::query("UPDATE spaces_knowledge_chunks SET metadata=$1, updated_at=$2 WHERE id=$3")
        .bind(sqlx::types::Json(metadata))
        .bind(now)
        .bind(chunk_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    Ok(())
}
