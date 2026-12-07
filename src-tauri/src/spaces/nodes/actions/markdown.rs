use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    path::Path,
};

use serde_json::Value;
use sqlx::{Row, Sqlite, Transaction};

use crate::{
    documents::markdown_media,
    foundation::app_error::AppError,
    spaces::{
        assets::{node_payload, to_webview_url},
        db,
        knowledge::grounding,
    },
};

const NODE_MEDIA_PREFIX: &str = "knovum-node://";

pub(super) struct PreparedMarkdown {
    pub(super) title: String,
    pub(super) text: String,
    pub(super) embedded_node_ids: Vec<String>,
    pub(super) cited_node_ids: Vec<String>,
    pub(super) citations: Vec<Value>,
}

pub(super) fn clean_title(action: &str, title: &str) -> Result<String, AppError> {
    let cleaned = grounding::prompt::strip_citation_markers(title);
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid(format!("{action} requires title")));
    }
    Ok(trimmed.to_owned())
}

pub(super) fn strip_duplicate_heading(content: &str, title: &str) -> String {
    match node_payload::extract_markdown_heading(content) {
        Some((heading, rest))
            if grounding::prompt::strip_citation_markers(&heading).trim() == title
                && !rest.trim().is_empty() =>
        {
            rest
        }
        _ => content.to_owned(),
    }
}

pub(super) async fn prepare_new(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    run_id: Option<&str>,
    title: &str,
    content: &str,
) -> Result<PreparedMarkdown, AppError> {
    let title = clean_title("create-node", title)?;
    let body = strip_duplicate_heading(content, &title);
    let (rewritten, embedded_node_ids) =
        resolve_embedded_media(tx, space_id, "create-node", &body).await?;
    let (text, citations, cited_node_ids) = match run_id {
        Some(run_id) => {
            let finalized =
                grounding::finalize_run_citations(tx, space_id, run_id, &rewritten, None).await?;
            (
                finalized.text,
                finalized.citations,
                finalized.cited_node_ids,
            )
        }
        None => (rewritten, Vec::new(), Vec::new()),
    };
    Ok(PreparedMarkdown {
        title,
        text,
        embedded_node_ids,
        cited_node_ids,
        citations,
    })
}

pub(super) async fn resolve_embedded_media(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    action: &str,
    markdown: &str,
) -> Result<(String, Vec<String>), AppError> {
    let mut requested_ids = BTreeSet::new();
    let _ = markdown_media::rewrite_markdown_media(markdown, |dest_url| {
        if let Some(id) = dest_url.trim().strip_prefix(NODE_MEDIA_PREFIX) {
            let trimmed = id.trim();
            if !trimmed.is_empty() {
                requested_ids.insert(trimmed.to_owned());
            }
        }
        Ok(None)
    });
    if requested_ids.is_empty() {
        return Ok((markdown.to_owned(), Vec::new()));
    }

    let requested_vec: Vec<&str> = requested_ids.iter().map(String::as_str).collect();
    let rows = sqlx::query(
        "SELECT id, json_extract(data,'$.assetPath') AS asset_path FROM spaces_nodes \
         WHERE space_id=$1 AND kind IN ('image', 'video') AND deleted_at IS NULL \
           AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(&requested_vec))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut path_by_id = HashMap::with_capacity(rows.len());
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let asset_path: Option<String> = row.try_get("asset_path").map_err(db::sql_error)?;
        if let Some(path) = asset_path {
            path_by_id.insert(id, path);
        }
    }

    let mut urls: BTreeMap<String, String> = BTreeMap::new();
    let mut embedded_ids = Vec::with_capacity(requested_ids.len());
    for media_node_id in requested_ids {
        let asset_path = path_by_id.get(&media_node_id).ok_or_else(|| {
            AppError::invalid(format!(
                "{action} referenced media node {media_node_id} was not found in this Space"
            ))
        })?;
        let url = to_webview_url(Path::new(asset_path)).map_err(AppError::internal)?;
        urls.insert(media_node_id.clone(), url);
        embedded_ids.push(media_node_id);
    }

    let rewritten = markdown_media::rewrite_markdown_media(markdown, |dest_url| {
        Ok(dest_url
            .trim()
            .strip_prefix(NODE_MEDIA_PREFIX)
            .map(str::trim)
            .and_then(|id| urls.get(id).cloned()))
    })
    .map_err(AppError::internal)?;

    Ok((rewritten, embedded_ids))
}
