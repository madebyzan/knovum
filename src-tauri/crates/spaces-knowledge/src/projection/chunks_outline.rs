use serde_json::{json, Value};
use sqlx::{Row, SqliteConnection};

use super::chunks::{decode_chunk_row, load_role_counts, natural_chunk_order, NodeChunksSlice};
use knovum_spaces_db as db;

const MAX_HEADING_OUTLINE_ENTRIES: usize = 32;

/// Progressive-disclosure L1 outline query: returns only structural overview chunks
/// (`summary` and `chapter`), bounded by `limit`, plus total chunk count and per-role counts.
/// Because `summary` and `chapter` always sort first in `natural_chunk_order!`, `next_offset`
/// points directly to the first unread chunk for seamless `read_node_chunks` pagination.
pub(super) async fn query_outline(
    connection: &mut SqliteConnection,
    space_id: &str,
    node_id: &str,
    limit: i64,
) -> Result<NodeChunksSlice, String> {
    let total_chunks: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_current_knowledge_chunks c \
         JOIN spaces_semantic_nodes n ON n.id=c.node_id AND n.space_id=c.space_id \
         WHERE c.space_id=$1 AND c.node_id=$2",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_one(&mut *connection)
    .await
    .map_err(db::sql_error)?;

    let roles = load_role_counts(connection, space_id, node_id).await?;
    let rows = sqlx::query(concat!(
        "SELECT c.id, c.kind, c.source_revision, c.text, c.locator, \
           json_extract(c.metadata,'$.role') AS role \
         FROM spaces_current_knowledge_chunks c \
         JOIN spaces_semantic_nodes n ON n.id=c.node_id AND n.space_id=c.space_id \
         WHERE c.space_id=$1 AND c.node_id=$2 \
           AND json_extract(c.metadata,'$.role') IN ('summary', 'chapter') \
         ORDER BY ",
        natural_chunk_order!(),
        " LIMIT $3",
    ))
    .bind(space_id)
    .bind(node_id)
    .bind(limit.max(0))
    .fetch_all(&mut *connection)
    .await
    .map_err(db::sql_error)?;

    let chunks = rows
        .into_iter()
        .map(decode_chunk_row)
        .collect::<Result<Vec<Value>, String>>()?;
    let returned = chunks.len() as i64;
    Ok(NodeChunksSlice {
        total_chunks,
        next_offset: (returned < total_chunks).then_some(returned),
        roles,
        chunks,
    })
}

/// Extracts a compact, navigable table of contents from indexed heading/section metadata,
/// giving Agents exact `chunkId` and `offset` jump targets for `read_node_chunks` without
/// scanning a long document page by page.
pub(super) async fn query_heading_outline(
    connection: &mut SqliteConnection,
    space_id: &str,
    node_id: &str,
) -> Result<Vec<Value>, String> {
    let rows = sqlx::query(concat!(
        "WITH ordered AS ( \
           SELECT c.id, \
             ROW_NUMBER() OVER (ORDER BY ",
        natural_chunk_order!(),
        ") - 1 AS offset, \
             COALESCE( \
               NULLIF(trim(json_extract(c.metadata,'$.heading')), ''), \
               NULLIF(trim(json_extract(c.locator,'$.location.section')), '') \
             ) AS heading, \
             CAST(json_extract(c.locator,'$.location.page') AS INTEGER) AS page, \
             CAST(json_extract(c.locator,'$.location.slide') AS INTEGER) AS slide, \
             CAST(json_extract(c.locator,'$.location.lineStart') AS INTEGER) AS line_start \
           FROM spaces_current_knowledge_chunks c \
           JOIN spaces_semantic_nodes n ON n.id=c.node_id AND n.space_id=c.space_id \
           WHERE c.space_id=$1 AND c.node_id=$2 \
         ) \
         SELECT id, offset, heading, page, slide, line_start \
         FROM ordered WHERE heading IS NOT NULL ORDER BY offset",
    ))
    .bind(space_id)
    .bind(node_id)
    .fetch_all(&mut *connection)
    .await
    .map_err(db::sql_error)?;

    let mut entries = Vec::new();
    let mut last_heading: Option<String> = None;
    for row in rows {
        let heading: String = row.try_get("heading").map_err(db::sql_error)?;
        if last_heading.as_deref() == Some(heading.as_str()) {
            continue;
        }
        last_heading = Some(heading.clone());
        let mut item = json!({
            "heading": heading,
            "chunkId": row.try_get::<String, _>("id").map_err(db::sql_error)?,
            "offset": row.try_get::<i64, _>("offset").map_err(db::sql_error)?,
        });
        if let Some(page) = row
            .try_get::<Option<i64>, _>("page")
            .map_err(db::sql_error)?
        {
            item["page"] = Value::from(page);
        }
        if let Some(slide) = row
            .try_get::<Option<i64>, _>("slide")
            .map_err(db::sql_error)?
        {
            item["slide"] = Value::from(slide);
        }
        if let Some(line_start) = row
            .try_get::<Option<i64>, _>("line_start")
            .map_err(db::sql_error)?
        {
            item["lineStart"] = Value::from(line_start);
        }
        entries.push(item);
        if entries.len() >= MAX_HEADING_OUTLINE_ENTRIES {
            break;
        }
    }
    Ok(entries)
}
