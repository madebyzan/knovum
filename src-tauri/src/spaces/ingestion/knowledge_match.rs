use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;
use sqlx::{types::Json, Row, SqlitePool};
use tauri::AppHandle;

use super::{
    contracts::{
        DuplicateNodeMatch, KnowledgeMatchRequest, KnowledgeMatchResponse, SemanticNodeMatch,
    },
    object_match::match_knowledge_objects,
    url_normalize::normalize_url,
};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        db,
        queries::knowledge_projection::{self, SearchFilter, SearchOutputMode},
    },
};

pub(super) struct AuthorizedSpace {
    pub(super) id: String,
    pub(super) title: String,
}

pub(crate) async fn match_knowledge(
    app: &AppHandle,
    allowed_space_ids: Option<&BTreeSet<String>>,
    request: KnowledgeMatchRequest,
) -> Result<KnowledgeMatchResponse, AppError> {
    let pool = db::pool(app).await?;
    let spaces = authorized_spaces(pool, allowed_space_ids, request.space_ids.as_deref()).await?;
    if spaces.is_empty() {
        return Ok(KnowledgeMatchResponse {
            duplicates: Vec::new(),
            related: Vec::new(),
            objects: Vec::new(),
        });
    }
    let limit = request.limit.unwrap_or(8).clamp(1, 20) as usize;
    let duplicates = match request
        .url
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        Some(raw_url) => find_url_duplicates(pool, &spaces, &normalize_url(raw_url)?).await?,
        None => Vec::new(),
    };
    let query_text = compose_query_text(request.title.as_deref(), request.text.as_deref());
    let (related, objects) = if let Some(query) = query_text {
        let related = search_related_nodes(app, &spaces, &query, limit).await?;
        let objects = match_knowledge_objects(pool, &spaces, &query, limit).await?;
        (related, objects)
    } else {
        (Vec::new(), Vec::new())
    };
    Ok(KnowledgeMatchResponse {
        duplicates,
        related,
        objects,
    })
}

async fn authorized_spaces(
    pool: &SqlitePool,
    allowed_space_ids: Option<&BTreeSet<String>>,
    requested_space_ids: Option<&[String]>,
) -> Result<Vec<AuthorizedSpace>, AppError> {
    let rows = sqlx::query(
        "SELECT id, title FROM spaces WHERE archived_at IS NULL ORDER BY last_opened_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    let requested_set: Option<BTreeSet<&str>> =
        requested_space_ids.map(|ids| ids.iter().map(String::as_str).collect());
    let mut spaces = Vec::new();
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        if let Some(allowed) = allowed_space_ids {
            if !allowed.contains(&id) {
                continue;
            }
        }
        if let Some(ref requested) = requested_set {
            if !requested.contains(id.as_str()) {
                continue;
            }
        }
        spaces.push(AuthorizedSpace {
            id,
            title: row.try_get("title").map_err(db::sql_error)?,
        });
    }
    Ok(spaces)
}

async fn find_url_duplicates(
    pool: &SqlitePool,
    spaces: &[AuthorizedSpace],
    normalized_url: &str,
) -> Result<Vec<DuplicateNodeMatch>, AppError> {
    let space_titles: BTreeMap<&str, &str> = spaces
        .iter()
        .map(|space| (space.id.as_str(), space.title.as_str()))
        .collect();
    let space_ids: Vec<&str> = spaces.iter().map(|space| space.id.as_str()).collect();
    let rows = sqlx::query(
        "SELECT id, space_id, updated_at, \
                json_extract(data, '$.title') AS title, \
                json_extract(data, '$.url') AS url, \
                json_extract(data, '$.canonicalUrl') AS canonical_url \
         FROM spaces_nodes \
         WHERE kind='website' AND deleted_at IS NULL \
           AND space_id IN (SELECT value FROM json_each($1)) \
         ORDER BY updated_at DESC",
    )
    .bind(Json(&space_ids))
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;
    let mut matches = Vec::new();
    for row in rows {
        let url: Option<String> = row.try_get("url").map_err(db::sql_error)?;
        let canonical: Option<String> = row.try_get("canonical_url").map_err(db::sql_error)?;
        let hit = [url.as_deref(), canonical.as_deref()]
            .into_iter()
            .flatten()
            .filter_map(|value| normalize_url(value).ok())
            .any(|value| value == normalized_url);
        if hit {
            let space_id: String = row.try_get("space_id").map_err(db::sql_error)?;
            let space_title = space_titles
                .get(space_id.as_str())
                .copied()
                .unwrap_or_default()
                .to_owned();
            matches.push(DuplicateNodeMatch {
                node_id: row.try_get("id").map_err(db::sql_error)?,
                space_id,
                space_title,
                title: row
                    .try_get::<Option<String>, _>("title")
                    .map_err(db::sql_error)?
                    .unwrap_or_default(),
                url: url.unwrap_or_else(|| normalized_url.to_owned()),
                updated_at: row.try_get("updated_at").map_err(db::sql_error)?,
            });
        }
    }
    Ok(matches)
}

async fn search_related_nodes(
    app: &AppHandle,
    spaces: &[AuthorizedSpace],
    query: &str,
    limit: usize,
) -> Result<Vec<SemanticNodeMatch>, AppError> {
    let scoped_spaces = &spaces[..spaces.len().min(24)];
    let space_id_refs: Vec<&str> = scoped_spaces.iter().map(|s| s.id.as_str()).collect();
    let shared_vector = knowledge_projection::embed_search_query(app, query, &space_id_refs).await;
    let per_space_limit = i64::from(limit.min(8) as u8);
    let mut best_by_node: BTreeMap<String, SemanticNodeMatch> = BTreeMap::new();
    for space in scoped_spaces {
        let Ok(Value::Array(hits)) = knowledge_projection::search_knowledge_hybrid_with_vector(
            app,
            &space.id,
            &SearchFilter {
                query: query.to_owned(),
                limit: per_space_limit,
                node_ids: None,
                roles: None,
                mode: SearchOutputMode::Passages,
            },
            shared_vector.as_deref(),
        )
        .await
        else {
            continue;
        };
        for hit in hits {
            let kind = hit["nodeKind"].as_str().unwrap_or("note");
            if kind == "credential" {
                continue;
            }
            let Some(node_id) = hit["nodeId"].as_str() else {
                continue;
            };
            let score = hit["score"].as_f64().unwrap_or(0.0);
            let candidate = SemanticNodeMatch {
                node_id: node_id.to_owned(),
                space_id: space.id.clone(),
                space_title: space.title.clone(),
                kind: kind.to_owned(),
                title: hit["nodeTitle"].as_str().unwrap_or_default().to_owned(),
                excerpt: hit["text"]
                    .as_str()
                    .unwrap_or_default()
                    .chars()
                    .take(280)
                    .collect(),
                score,
            };
            let replace = best_by_node
                .get(node_id)
                .is_none_or(|existing| candidate.score > existing.score);
            if replace {
                best_by_node.insert(node_id.to_owned(), candidate);
            }
        }
    }
    let mut results: Vec<_> = best_by_node.into_values().collect();
    results.sort_by(|a, b| b.score.total_cmp(&a.score));
    results.truncate(limit);
    Ok(results)
}

fn compose_query_text(title: Option<&str>, text: Option<&str>) -> Option<String> {
    let mut parts = Vec::new();
    if let Some(title) = title.map(str::trim).filter(|v| !v.is_empty()) {
        parts.push(title);
    }
    if let Some(text) = text.map(str::trim).filter(|v| !v.is_empty()) {
        parts.push(text);
    }
    if parts.is_empty() {
        return None;
    }
    Some(parts.join(" ").chars().take(1_200).collect())
}
