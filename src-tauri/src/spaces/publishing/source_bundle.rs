use std::collections::HashSet;

use serde_json::Value;
use sqlx::{Row, SqlitePool};
use tauri::AppHandle;

use super::{
    contracts::{PublishLinkedNodePreview, PublishSourceNode, MAX_PUBLISH_SOURCES},
    markdown_assets::extract_inline_markdown_assets,
    source_extract::{
        clean_str, extract_markdown_or_text, extract_media_assets, extract_node_title,
        extract_quotes_and_citations, is_private_node_kind, truncate_excerpt, MAX_EXCERPT_CHARS,
    },
};
use crate::spaces::db;

const MAX_CHUNK_CHARS: usize = 16_000;

async fn load_knowledge_chunks(
    pool: &SqlitePool,
    space_id: &str,
    node_id: &str,
) -> Result<String, String> {
    let rows = sqlx::query(
        "SELECT text FROM spaces_knowledge_chunks
         WHERE space_id = $1 AND node_id = $2
         ORDER BY created_at ASC LIMIT 40",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut out = String::new();
    for row in rows {
        let chunk: String = row.try_get("text").unwrap_or_default();
        let trimmed = chunk.trim();
        if trimmed.is_empty() {
            continue;
        }
        if !out.is_empty() {
            out.push_str("\n\n");
        }
        out.push_str(trimmed);
        if out.chars().count() >= MAX_CHUNK_CHARS {
            break;
        }
    }
    Ok(out)
}

async fn load_annotations(
    pool: &SqlitePool,
    space_id: &str,
    node_id: &str,
) -> Result<Vec<String>, String> {
    let rows = sqlx::query(
        "SELECT quote, comment FROM spaces_node_annotations
         WHERE space_id = $1 AND node_id = $2
         ORDER BY created_at ASC LIMIT 32",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut out = Vec::new();
    for row in rows {
        let quote: Option<String> = row.try_get("quote").unwrap_or(None);
        let comment: Option<String> = row.try_get("comment").unwrap_or(None);
        match (
            quote.as_deref().map(str::trim).filter(|s| !s.is_empty()),
            comment.as_deref().map(str::trim).filter(|s| !s.is_empty()),
        ) {
            (Some(q), Some(c)) => out.push(format!("\"{q}\" — {c}")),
            (Some(q), None) => out.push(q.to_owned()),
            (None, Some(c)) => out.push(c.to_owned()),
            (None, None) => {}
        }
    }
    Ok(out)
}

async fn load_linked_nodes(
    pool: &SqlitePool,
    space_id: &str,
    node_id: &str,
    selected: &HashSet<String>,
) -> Result<Vec<PublishLinkedNodePreview>, String> {
    let rows = sqlx::query(
        "SELECT r.kind AS relation_kind, n.id, n.kind AS node_kind, n.data
         FROM spaces_relations r
         JOIN spaces_nodes n
           ON n.space_id = r.space_id
          AND n.deleted_at IS NULL
          AND n.id = CASE WHEN r.source_id = $2 THEN r.target_id ELSE r.source_id END
         WHERE r.space_id = $1
           AND (r.source_id = $2 OR r.target_id = $2)
         LIMIT 16",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut previews = Vec::new();
    for row in rows {
        let linked_id: String = row.try_get("id").map_err(db::sql_error)?;
        if selected.contains(&linked_id) {
            continue;
        }
        let relation_kind: String = row.try_get("relation_kind").map_err(db::sql_error)?;
        let node_kind: String = row.try_get("node_kind").map_err(db::sql_error)?;
        if node_kind == "credential" {
            continue;
        }
        let raw_data: String = row.try_get("data").map_err(db::sql_error)?;
        let parsed: Value = serde_json::from_str(&raw_data).unwrap_or(Value::Null);
        let title = extract_node_title(&node_kind, &parsed);
        let text = extract_markdown_or_text(&node_kind, &parsed);
        previews.push(PublishLinkedNodePreview {
            node_id: linked_id,
            kind: node_kind.clone(),
            title,
            relation_kind,
            excerpt: truncate_excerpt(&text, MAX_EXCERPT_CHARS),
            is_private_source: is_private_node_kind(&node_kind),
        });
    }
    Ok(previews)
}

pub(crate) async fn collect_from_pool(
    pool: &SqlitePool,
    app: Option<&AppHandle>,
    space_id: &str,
    node_ids: &[String],
) -> Result<Vec<PublishSourceNode>, String> {
    if node_ids.is_empty() {
        return Err("Select at least one node to publish".into());
    }
    if node_ids.len() > MAX_PUBLISH_SOURCES {
        return Err(format!(
            "At most {MAX_PUBLISH_SOURCES} nodes can be published together"
        ));
    }
    let selected_set: HashSet<String> = node_ids.iter().cloned().collect();
    let mut results = Vec::with_capacity(node_ids.len());

    for node_id in node_ids {
        let row = sqlx::query(
            "SELECT kind, data FROM spaces_nodes
             WHERE space_id = $1 AND id = $2 AND deleted_at IS NULL",
        )
        .bind(space_id)
        .bind(node_id)
        .fetch_optional(pool)
        .await
        .map_err(db::sql_error)?;
        let Some(row) = row else {
            continue;
        };
        let kind: String = row.try_get("kind").map_err(db::sql_error)?;
        if kind == "credential" {
            return Err("Credential nodes contain secrets and cannot be published".into());
        }
        let raw_data: String = row.try_get("data").map_err(db::sql_error)?;
        let data: Value = serde_json::from_str(&raw_data).map_err(db::json_error)?;
        let title = extract_node_title(&kind, &data);
        let mut own_text = if kind == "website" {
            clean_str(&data, "notes")
        } else {
            extract_markdown_or_text(&kind, &data)
        };
        let (mut quoted_excerpts, citations) =
            extract_quotes_and_citations(node_id, &kind, &title, &data);
        if own_text.is_empty()
            && quoted_excerpts.is_empty()
            && !matches!(kind.as_str(), "video" | "image")
        {
            let indexed = load_knowledge_chunks(pool, space_id, node_id)
                .await
                .unwrap_or_default();
            if !indexed.is_empty() {
                if matches!(kind.as_str(), "website" | "file" | "audio") {
                    quoted_excerpts.push(indexed);
                } else {
                    own_text = indexed;
                }
            }
        }
        let annotations = load_annotations(pool, space_id, node_id)
            .await
            .unwrap_or_default();
        quoted_excerpts.extend(annotations);
        let mut assets = extract_media_assets(app, node_id, &data);
        let existing_paths: HashSet<String> = assets.iter().map(|a| a.asset_path.clone()).collect();
        let (normalized_text, inline_assets) = extract_inline_markdown_assets(
            pool,
            app,
            space_id,
            node_id,
            &own_text,
            &existing_paths,
        )
        .await;
        own_text = normalized_text;
        assets.extend(inline_assets);
        let linked_nodes = load_linked_nodes(pool, space_id, node_id, &selected_set).await?;

        results.push(PublishSourceNode {
            node_id: node_id.clone(),
            space_id: space_id.to_owned(),
            kind: kind.clone(),
            title,
            own_text,
            quoted_excerpts,
            citations,
            assets,
            linked_nodes,
            is_private_source: is_private_node_kind(&kind),
        });
    }
    if results.is_empty() {
        return Err("None of the selected nodes are available to publish".into());
    }
    Ok(results)
}

pub(crate) async fn collect(
    app: &AppHandle,
    space_id: &str,
    node_ids: &[String],
) -> Result<Vec<PublishSourceNode>, String> {
    let pool = db::pool(app).await?;
    collect_from_pool(pool, Some(app), space_id, node_ids).await
}
