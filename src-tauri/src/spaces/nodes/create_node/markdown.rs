use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
};

use serde_json::json;
use sqlx::{Sqlite, Transaction};

use super::PreparedNode;
use crate::{
    foundation::app_error::AppError,
    spaces::{
        assets::{markdown_media, node_payload, to_webview_url},
        db,
    },
};

const NODE_MEDIA_PREFIX: &str = "knovum-node://";

pub(super) async fn prepare(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    title: &str,
    content: &str,
) -> Result<PreparedNode, AppError> {
    let body = match node_payload::extract_markdown_heading(content) {
        Some((heading, rest)) if heading.trim() == title && !rest.trim().is_empty() => rest,
        _ => content.to_owned(),
    };
    let (rewritten, embedded_node_ids) = resolve_embedded_media(tx, space_id, &body).await?;
    Ok(PreparedNode {
        kind: "markdown",
        width: 260.0,
        height: 184.0,
        data: json!({
            "kind": "markdown",
            "title": title,
            "text": rewritten,
        }),
        embedded_node_ids,
    })
}

async fn resolve_embedded_media(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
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

    let mut urls: BTreeMap<String, String> = BTreeMap::new();
    let mut embedded_ids = Vec::new();
    for media_node_id in requested_ids {
        let asset_path: Option<String> = sqlx::query_scalar(
            "SELECT json_extract(data,'$.assetPath') FROM spaces_nodes \
             WHERE space_id=$1 AND id=$2 AND kind IN ('image', 'video') AND deleted_at IS NULL",
        )
        .bind(space_id)
        .bind(&media_node_id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(db::sql_error)?
        .flatten();
        let asset_path = asset_path.ok_or_else(|| {
            AppError::invalid(format!(
                "create-node referenced media node {media_node_id} was not found in this Space"
            ))
        })?;
        let url = to_webview_url(Path::new(&asset_path)).map_err(AppError::internal)?;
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
