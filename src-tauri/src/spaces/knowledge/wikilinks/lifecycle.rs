use std::collections::{BTreeSet, HashMap};

use serde_json::Value;
use sqlx::{Row, Sqlite, Transaction};

use super::{
    extract::normalize_title,
    sync::{load_semantic_nodes, reconcile_source_relations, sync_for_node},
};
use crate::spaces::db;

pub(crate) async fn detach_deleted_nodes(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    node_ids: &[String],
) -> Result<(), String> {
    for id in node_ids {
        sqlx::query(
            "DELETE FROM spaces_relations \
             WHERE space_id = $1 AND origin = 'wikilink' AND (source_id = $2 OR target_id = $2)",
        )
        .bind(space_id)
        .bind(id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        sqlx::query("DELETE FROM spaces_wikilinks WHERE space_id = $1 AND source_node_id = $2")
            .bind(space_id)
            .bind(id)
            .execute(&mut **tx)
            .await
            .map_err(db::sql_error)?;
        sqlx::query(
            "UPDATE spaces_wikilinks SET target_node_id = NULL \
             WHERE space_id = $1 AND target_node_id = $2",
        )
        .bind(space_id)
        .bind(id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    }
    Ok(())
}

/// Re-resolves unresolved `spaces_wikilinks` rows (`target_node_id IS NULL`) matching any of the
/// supplied titles via the `(space_id, target_title_norm)` index, then reconciles derived
/// `spaces_relations` for the affected source nodes.
pub(crate) async fn reconcile_unresolved_for_titles(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    titles: &[String],
    now: i64,
) -> Result<(), String> {
    let norm_titles: BTreeSet<String> = titles
        .iter()
        .map(|title| normalize_title(title))
        .filter(|norm| !norm.is_empty())
        .collect();
    if norm_titles.is_empty() {
        return Ok(());
    }
    let norm_vec: Vec<&str> = norm_titles.iter().map(String::as_str).collect();
    let unresolved = sqlx::query(
        "SELECT id, source_node_id, target_title_norm FROM spaces_wikilinks \
         WHERE space_id = $1 AND target_node_id IS NULL \
           AND target_title_norm IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(&norm_vec))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    if unresolved.is_empty() {
        return Ok(());
    }
    let live_nodes = load_semantic_nodes(tx, space_id).await?;
    let mut title_matches: HashMap<String, Option<String>> = HashMap::new();
    for (id, title_norm) in &live_nodes {
        if title_norm.is_empty() || !norm_titles.contains(title_norm) {
            continue;
        }
        title_matches
            .entry(title_norm.clone())
            .and_modify(|slot| *slot = None)
            .or_insert_with(|| Some(id.clone()));
    }
    let mut touched_sources = BTreeSet::new();
    for row in unresolved {
        let row_id: String = row.try_get("id").map_err(db::sql_error)?;
        let src: String = row.try_get("source_node_id").map_err(db::sql_error)?;
        let norm: String = row.try_get("target_title_norm").map_err(db::sql_error)?;
        if let Some(Some(target_id)) = title_matches.get(&norm) {
            if target_id != &src {
                sqlx::query(
                    "UPDATE spaces_wikilinks SET target_node_id = $1, updated_at = $2 WHERE id = $3",
                )
                .bind(target_id)
                .bind(now)
                .bind(&row_id)
                .execute(&mut **tx)
                .await
                .map_err(db::sql_error)?;
                touched_sources.insert(src);
            }
        }
    }
    reconcile_sources_from_index(tx, space_id, &touched_sources, now).await
}

pub(crate) async fn restore_for_nodes(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    restored_ids: &[String],
    now: i64,
) -> Result<(), String> {
    if restored_ids.is_empty() {
        return Ok(());
    }
    let rows = sqlx::query(
        "SELECT id, kind, data FROM spaces_nodes \
         WHERE space_id = $1 AND deleted_at IS NULL \
           AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(restored_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut restored_titles = Vec::with_capacity(rows.len());
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let kind: String = row.try_get("kind").map_err(db::sql_error)?;
        let raw: String = row.try_get("data").map_err(db::sql_error)?;
        let data: Value = serde_json::from_str(&raw).map_err(db::json_error)?;
        if let Some(title) = data.get("title").and_then(Value::as_str) {
            if !title.trim().is_empty() {
                restored_titles.push(title.to_owned());
            }
        }
        sync_for_node(tx, space_id, &id, &kind, &data, now).await?;
    }
    reconcile_unresolved_for_titles(tx, space_id, &restored_titles, now).await
}

pub(crate) async fn transfer_to_space(
    tx: &mut Transaction<'_, Sqlite>,
    source_space_id: &str,
    target_space_id: &str,
    moved_node_ids: &[String],
    now: i64,
) -> Result<(), String> {
    let moved_set: BTreeSet<&str> = moved_node_ids.iter().map(String::as_str).collect();
    // Phase 1: Drop derived wikilink relations touching moved nodes in the source Space and move
    // outgoing wikilink rows to the target Space BEFORE nulling incoming targets in source Space,
    // so intra-selection links between moved nodes survive regardless of iteration order.
    for id in moved_node_ids {
        sqlx::query(
            "DELETE FROM spaces_relations \
             WHERE space_id = $1 AND origin = 'wikilink' AND (source_id = $2 OR target_id = $2)",
        )
        .bind(source_space_id)
        .bind(id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        sqlx::query(
            "UPDATE spaces_wikilinks SET space_id = $1, updated_at = $2 \
             WHERE space_id = $3 AND source_node_id = $4",
        )
        .bind(target_space_id)
        .bind(now)
        .bind(source_space_id)
        .bind(id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    }
    // Phase 2: Null target_node_id on links left behind in source_space_id that pointed at moved nodes.
    for id in moved_node_ids {
        sqlx::query(
            "UPDATE spaces_wikilinks SET target_node_id = NULL, updated_at = $1 \
             WHERE space_id = $2 AND target_node_id = $3",
        )
        .bind(now)
        .bind(source_space_id)
        .bind(id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    }
    let rows = sqlx::query(
        "SELECT id, source_node_id, target_node_id FROM spaces_wikilinks \
         WHERE space_id = $1 AND target_node_id IS NOT NULL",
    )
    .bind(target_space_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut moved_sources = BTreeSet::new();
    for row in rows {
        let row_id: String = row.try_get("id").map_err(db::sql_error)?;
        let src: String = row.try_get("source_node_id").map_err(db::sql_error)?;
        let target: String = row.try_get("target_node_id").map_err(db::sql_error)?;
        if moved_set.contains(src.as_str()) {
            moved_sources.insert(src);
            if !moved_set.contains(target.as_str()) {
                sqlx::query(
                    "UPDATE spaces_wikilinks SET target_node_id = NULL, updated_at = $1 WHERE id = $2",
                )
                .bind(now)
                .bind(&row_id)
                .execute(&mut **tx)
                .await
                .map_err(db::sql_error)?;
            }
        }
    }
    reconcile_sources_from_index(tx, target_space_id, &moved_sources, now).await?;
    let moved_titles: Vec<String> = sqlx::query_scalar(
        "SELECT COALESCE(json_extract(data, '$.title'), '') FROM spaces_nodes \
         WHERE space_id = $1 AND deleted_at IS NULL \
           AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(target_space_id)
    .bind(sqlx::types::Json(moved_node_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    reconcile_unresolved_for_titles(tx, target_space_id, &moved_titles, now).await
}

async fn reconcile_sources_from_index(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    sources: &BTreeSet<String>,
    now: i64,
) -> Result<(), String> {
    for src in sources {
        let targets: Vec<String> = sqlx::query_scalar(
            "SELECT DISTINCT target_node_id FROM spaces_wikilinks \
             WHERE space_id = $1 AND source_node_id = $2 AND target_node_id IS NOT NULL",
        )
        .bind(space_id)
        .bind(src)
        .fetch_all(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        let set: BTreeSet<String> = targets.into_iter().collect();
        reconcile_source_relations(tx, space_id, src, &set, now).await?;
    }
    Ok(())
}
