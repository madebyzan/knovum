use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    path::Path,
};

use serde_json::Value;
use sqlx::{Row, Sqlite, Transaction};

use crate::{
    foundation::app_error::AppError,
    spaces::{
        assets::node_payload,
        db,
        knowledge::{grounding, wikilinks},
    },
};
use knovum_documents::markdown_media;

pub(crate) const KNOVUM_NODE_PREFIX: &str = "knovum-node://";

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
    let linked = resolve_node_links(tx, space_id, "create-node", &rewritten).await?;
    let (text, citations, cited_node_ids) = match run_id {
        Some(run_id) => {
            let finalized =
                grounding::finalize_run_citations(tx, space_id, run_id, &linked, None).await?;
            (
                finalized.text,
                finalized.citations,
                finalized.cited_node_ids,
            )
        }
        None => (linked, Vec::new(), Vec::new()),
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
        if let Some(id) = strip_knovum_node_prefix(dest_url) {
            requested_ids.insert(id.to_owned());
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
        let url =
            markdown_media::to_webview_url(Path::new(asset_path)).map_err(AppError::internal)?;
        urls.insert(media_node_id.clone(), url);
        embedded_ids.push(media_node_id);
    }

    let rewritten = markdown_media::rewrite_markdown_media(markdown, |dest_url| {
        Ok(strip_knovum_node_prefix(dest_url).and_then(|id| urls.get(id).cloned()))
    })
    .map_err(AppError::internal)?;

    Ok((rewritten, embedded_ids))
}

/// Validates `[label](knovum-node://<nodeId>)` hyperlinks against live semantic nodes in `space_id`.
/// When a target's title is unique in the Space and safe for `[[Title]]` syntax, normalizes to a
/// native Knovum WikiLink (`[[TargetTitle]]` or `[[TargetTitle|label]]`); when titles collide or
/// contain reserved WikiLink delimiters, preserves `[label](knovum-node://<nodeId>)` so
/// `wikilinks::extract` and Tiptap bind unambiguously by `targetNodeId`.
pub(super) async fn resolve_node_links(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    action: &str,
    markdown: &str,
) -> Result<String, AppError> {
    if !markdown.to_ascii_lowercase().contains(KNOVUM_NODE_PREFIX) {
        return Ok(markdown.to_owned());
    }
    let mut requested_ids = BTreeSet::new();
    let _ = markdown_media::rewrite_markdown_links(markdown, |_label, dest_url| {
        if let Some(id) = strip_knovum_node_prefix(dest_url) {
            requested_ids.insert(id.to_owned());
        }
        Ok(None)
    });
    if requested_ids.is_empty() {
        return Ok(markdown.to_owned());
    }

    let rows = sqlx::query(
        "SELECT id, COALESCE(json_extract(data,'$.title'), '') AS title \
         FROM spaces_semantic_nodes WHERE space_id=$1",
    )
    .bind(space_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;

    let mut title_by_id: HashMap<String, String> = HashMap::with_capacity(rows.len());
    let mut title_counts: HashMap<String, usize> = HashMap::with_capacity(rows.len());
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let title: String = row.try_get("title").map_err(db::sql_error)?;
        let norm = wikilinks::extract::normalize_title(&title);
        if !norm.is_empty() {
            *title_counts.entry(norm).or_insert(0) += 1;
        }
        title_by_id.insert(id, title);
    }

    for node_id in &requested_ids {
        if !title_by_id.contains_key(node_id) {
            return Err(AppError::invalid(format!(
                "{action} referenced node {node_id} was not found in this Space"
            )));
        }
    }

    markdown_media::rewrite_markdown_links(markdown, |label, dest_url| {
        let Some(node_id) = strip_knovum_node_prefix(dest_url) else {
            return Ok(None);
        };
        let Some(target_title) = title_by_id.get(node_id) else {
            return Ok(None);
        };
        let clean_target = target_title.trim();
        let norm = wikilinks::extract::normalize_title(clean_target);
        let is_unique = !norm.is_empty() && title_counts.get(&norm).copied().unwrap_or(0) == 1;
        let clean_label = sanitize_wikilink_segment(label);
        if is_unique && is_clean_wikilink_segment(clean_target) {
            if clean_label.is_empty() || clean_label == clean_target {
                return Ok(Some(format!("[[{clean_target}]]")));
            }
            return Ok(Some(format!("[[{clean_target}|{clean_label}]]")));
        }
        // Ambiguous or delimiter-bearing title: keep exact `knovum-node://<nodeId>` with
        // bracket-free display text so backlink extraction and Tiptap both parse it cleanly.
        let raw_display = if label.trim().is_empty() {
            clean_target
        } else {
            label.trim()
        };
        let safe_display = sanitize_node_link_label(raw_display);
        let display = if safe_display.is_empty() {
            node_id
        } else {
            safe_display.as_str()
        };
        Ok(Some(format!("[{display}]({KNOVUM_NODE_PREFIX}{node_id})")))
    })
    .map_err(AppError::internal)
}

fn strip_knovum_node_prefix(raw: &str) -> Option<&str> {
    let trimmed = raw.trim();
    if trimmed.len() <= KNOVUM_NODE_PREFIX.len()
        || !trimmed[..KNOVUM_NODE_PREFIX.len()].eq_ignore_ascii_case(KNOVUM_NODE_PREFIX)
    {
        return None;
    }
    let id = trimmed[KNOVUM_NODE_PREFIX.len()..].trim();
    (!id.is_empty()).then_some(id)
}

fn is_clean_wikilink_segment(value: &str) -> bool {
    !value.is_empty() && !value.contains(['[', ']', '|', '\r', '\n'])
}

fn sanitize_wikilink_segment(value: &str) -> String {
    value
        .chars()
        .filter(|ch| !matches!(ch, '[' | ']' | '|' | '\r' | '\n'))
        .collect::<String>()
        .trim()
        .to_owned()
}

fn sanitize_node_link_label(value: &str) -> String {
    value
        .chars()
        .filter(|ch| !matches!(ch, '[' | ']' | '\r' | '\n'))
        .collect::<String>()
        .trim()
        .to_owned()
}
