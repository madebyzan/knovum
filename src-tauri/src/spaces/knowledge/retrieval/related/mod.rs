use std::collections::HashMap;

use arrow_array::RecordBatch;
use futures::TryStreamExt;
use lancedb::query::{ExecutableQuery, QueryBase, Select};
use serde::Serialize;
use sqlx::Row;
use tauri::{AppHandle, Runtime};

use crate::{ai::capabilities::embedding, spaces::db};

use super::{
    generation, lancedb_store::open_knowledge_table, predicates::escape_sql_literal,
    search::search_semantic_vector,
};

mod ranking;
mod source;
use ranking::{collect_match, RelatedContentItem};
use source::{centroid, source_vectors};

const SOURCE_LIMIT: usize = 4;
const CANDIDATE_LIMIT: i64 = 120;
const RESULT_LIMIT: usize = 12;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelatedContentResponse {
    state: &'static str,
    matches: Vec<RelatedContentItem>,
}

pub async fn list<R: Runtime>(
    app: &AppHandle<R>,
    space_id: &str,
    node_id: &str,
) -> Result<RelatedContentResponse, String> {
    if space_id.is_empty() || node_id.is_empty() {
        return Err("Space and content identifiers are required".to_owned());
    }
    let pool = db::pool(app).await?;
    let available: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_current_knowledge_chunks c \
         JOIN spaces_nodes n ON n.id=c.node_id AND n.space_id=c.space_id \
         WHERE c.space_id=$1 AND c.node_id=$2 AND n.deleted_at IS NULL",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_one(pool)
    .await
    .map_err(db::sql_error)?;
    if available == 0 {
        return Ok(RelatedContentResponse {
            state: "no_content",
            matches: Vec::new(),
        });
    }
    let Some(generation) =
        generation::find_active(pool, space_id, embedding::EMBEDDING_SPEC_ID).await?
    else {
        return Ok(RelatedContentResponse {
            state: "unindexed",
            matches: Vec::new(),
        });
    };
    let rows = sqlx::query(
        "WITH indexed AS ( \
           SELECT c.id, c.source_revision, \
                  ROW_NUMBER() OVER (ORDER BY c.created_at, c.id) AS position, \
                  COUNT(*) OVER () AS total \
           FROM spaces_current_knowledge_chunks c \
           JOIN spaces_chunk_embeddings e ON e.chunk_id=c.id AND e.source_revision=c.source_revision \
             AND e.generation_id=$3 AND e.embedding_spec_id=$4 \
           WHERE c.space_id=$1 AND c.node_id=$2 \
         ) \
         SELECT id, source_revision FROM indexed \
         WHERE position IN (1, (total+2)/3, (2*total+2)/3, total) \
         ORDER BY position LIMIT $5",
    )
    .bind(space_id)
    .bind(node_id)
    .bind(&generation.id)
    .bind(&generation.embedding_spec_id)
    .bind(SOURCE_LIMIT as i64)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    if rows.is_empty() {
        return Ok(RelatedContentResponse {
            state: "unindexed",
            matches: Vec::new(),
        });
    }
    let chunk_revisions = rows
        .iter()
        .map(|row| {
            Ok((
                row.try_get::<String, _>("id").map_err(db::sql_error)?,
                row.try_get::<String, _>("source_revision")
                    .map_err(db::sql_error)?,
            ))
        })
        .collect::<Result<HashMap<_, _>, String>>()?;
    let table = open_knowledge_table(app).await?;
    let id_filter = chunk_revisions
        .keys()
        .map(|id| format!("'{}'", escape_sql_literal(id)))
        .collect::<Vec<_>>()
        .join(",");
    let filter = format!(
        "space_id = '{}' AND node_id = '{}' AND generation_id = '{}' \
         AND embedding_spec_id = '{}' AND chunk_id IN ({id_filter})",
        escape_sql_literal(space_id),
        escape_sql_literal(node_id),
        escape_sql_literal(&generation.id),
        escape_sql_literal(&generation.embedding_spec_id),
    );
    let batches = table
        .query()
        .select(Select::columns(&["chunk_id", "source_revision", "vector"]))
        .only_if(filter)
        .limit(SOURCE_LIMIT)
        .execute()
        .await
        .map_err(|error| format!("Failed to read source embeddings: {error}"))?
        .try_collect::<Vec<RecordBatch>>()
        .await
        .map_err(|error| format!("Failed to collect source embeddings: {error}"))?;
    let vectors = source_vectors(&batches, &chunk_revisions)?;
    if vectors.is_empty() {
        return Err("Current source embeddings are missing from the retrieval index".to_owned());
    }
    let still_active = generation::active(pool, space_id, embedding::EMBEDDING_SPEC_ID).await?;
    if still_active.id != generation.id {
        return Err(generation::REBUILD_REQUIRED.to_owned());
    }
    let query = centroid(&vectors)?;
    let mut content_by_node_id: HashMap<String, RelatedContentItem> = HashMap::new();
    for match_value in
        search_semantic_vector(app, space_id, &query, None, Some(node_id), CANDIDATE_LIMIT).await?
    {
        collect_match(&mut content_by_node_id, &match_value, node_id)?;
    }
    let mut matches = content_by_node_id.into_values().collect::<Vec<_>>();
    matches.sort_by(|left, right| right.score.total_cmp(&left.score));
    matches.truncate(RESULT_LIMIT);
    Ok(RelatedContentResponse {
        state: "ready",
        matches,
    })
}
