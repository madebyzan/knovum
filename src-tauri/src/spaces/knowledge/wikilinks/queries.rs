use sqlx::{Row, SqlitePool};
use tauri::{AppHandle, Runtime};

use super::{
    contracts::{NodeWikiLinksProjection, WikiLinkBacklink, WikiLinkOutgoing},
    extract::normalize_title,
};
use crate::{foundation::app_error::AppError, spaces::db};

#[tauri::command]
pub async fn get_node_wikilinks<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
    node_id: String,
) -> Result<NodeWikiLinksProjection, AppError> {
    let pool = db::pool(&app).await?;
    Ok(load_node_wikilinks(pool, &space_id, &node_id).await?)
}

pub(crate) async fn load_node_wikilinks(
    pool: &SqlitePool,
    space_id: &str,
    node_id: &str,
) -> Result<NodeWikiLinksProjection, String> {
    let backlink_rows = sqlx::query(
        "SELECT w.source_node_id, COALESCE(json_extract(s.data, '$.title'), '') AS source_title, \
                s.kind AS source_kind, w.context_snippet, w.alias, w.occurrence_index \
         FROM spaces_wikilinks w \
         JOIN spaces_semantic_nodes s ON s.id = w.source_node_id AND s.space_id = w.space_id \
         WHERE w.space_id = $1 AND w.target_node_id = $2 \
         ORDER BY s.updated_at DESC, w.occurrence_index ASC",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut backlinks = Vec::with_capacity(backlink_rows.len());
    for row in backlink_rows {
        backlinks.push(decode_backlink(row)?);
    }

    let outgoing_rows = sqlx::query(
        "SELECT w.target_node_id, COALESCE(json_extract(t.data, '$.title'), w.target_title) AS target_title, \
                t.kind AS target_kind, w.alias \
         FROM spaces_wikilinks w \
         LEFT JOIN spaces_semantic_nodes t ON t.id = w.target_node_id AND t.space_id = w.space_id \
         WHERE w.space_id = $1 AND w.source_node_id = $2 \
         ORDER BY w.occurrence_index ASC",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut outgoing = Vec::with_capacity(outgoing_rows.len());
    for row in outgoing_rows {
        let target_node_id: Option<String> =
            row.try_get("target_node_id").map_err(db::sql_error)?;
        let target_kind: Option<String> = row.try_get("target_kind").map_err(db::sql_error)?;
        let resolved = target_node_id.is_some() && target_kind.is_some();
        outgoing.push(WikiLinkOutgoing {
            target_node_id: if resolved { target_node_id } else { None },
            target_title: row.try_get("target_title").map_err(db::sql_error)?,
            target_kind,
            alias: row.try_get("alias").map_err(db::sql_error)?,
            resolved,
        });
    }

    let current_title: Option<String> = sqlx::query_scalar(
        "SELECT json_extract(data, '$.title') FROM spaces_semantic_nodes \
         WHERE space_id = $1 AND id = $2",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?
    .flatten();

    let mut unresolved_mentions = Vec::new();
    if let Some(title_norm) = current_title
        .as_deref()
        .map(normalize_title)
        .filter(|value| !value.is_empty())
    {
        let mention_rows = sqlx::query(
            "SELECT w.source_node_id, COALESCE(json_extract(s.data, '$.title'), '') AS source_title, \
                    s.kind AS source_kind, w.context_snippet, w.alias, w.occurrence_index \
             FROM spaces_wikilinks w \
             JOIN spaces_semantic_nodes s ON s.id = w.source_node_id AND s.space_id = w.space_id \
             WHERE w.space_id = $1 AND w.target_node_id IS NULL \
               AND w.target_title_norm = $2 AND w.source_node_id <> $3 \
             ORDER BY s.updated_at DESC, w.occurrence_index ASC",
        )
        .bind(space_id)
        .bind(&title_norm)
        .bind(node_id)
        .fetch_all(pool)
        .await
        .map_err(db::sql_error)?;
        for row in mention_rows {
            unresolved_mentions.push(decode_backlink(row)?);
        }
    }

    Ok(NodeWikiLinksProjection {
        backlinks,
        outgoing,
        unresolved_mentions,
    })
}

fn decode_backlink(row: sqlx::sqlite::SqliteRow) -> Result<WikiLinkBacklink, String> {
    let occurrence_index: i64 = row.try_get("occurrence_index").map_err(db::sql_error)?;
    Ok(WikiLinkBacklink {
        source_node_id: row.try_get("source_node_id").map_err(db::sql_error)?,
        source_title: row.try_get("source_title").map_err(db::sql_error)?,
        source_kind: row.try_get("source_kind").map_err(db::sql_error)?,
        context_snippet: row.try_get("context_snippet").map_err(db::sql_error)?,
        alias: row.try_get("alias").map_err(db::sql_error)?,
        occurrence_index: u32::try_from(occurrence_index).unwrap_or(0),
    })
}
