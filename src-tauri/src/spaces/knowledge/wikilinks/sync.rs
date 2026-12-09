use std::collections::{BTreeSet, HashMap};

use serde_json::Value;
use sqlx::{Row, Sqlite, Transaction};
use uuid::Uuid;

use super::extract::{extract_from_payload, is_wikilink_source_kind, normalize_title};
use crate::spaces::{
    db,
    knowledge::contracts::{RelationKind, RelationOrigin},
};

pub(crate) async fn sync_for_node(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    source_node_id: &str,
    kind: &str,
    data: &Value,
    now: i64,
) -> Result<(), String> {
    if !is_wikilink_source_kind(kind) {
        return Ok(());
    }
    let extracted = extract_from_payload(kind, data);
    if extracted.is_empty() {
        let had_existing: Option<i64> = sqlx::query_scalar(
            "SELECT 1 FROM spaces_wikilinks WHERE space_id = $1 AND source_node_id = $2 LIMIT 1",
        )
        .bind(space_id)
        .bind(source_node_id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        if had_existing.is_none() {
            return Ok(());
        }
    }
    let live_nodes = load_semantic_nodes(tx, space_id).await?;
    let mut title_matches: HashMap<String, Option<String>> = HashMap::new();
    for (id, title_norm) in &live_nodes {
        if id == source_node_id || title_norm.is_empty() {
            continue;
        }
        title_matches
            .entry(title_norm.clone())
            .and_modify(|slot| *slot = None)
            .or_insert_with(|| Some(id.clone()));
    }

    sqlx::query("DELETE FROM spaces_wikilinks WHERE space_id = $1 AND source_node_id = $2")
        .bind(space_id)
        .bind(source_node_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;

    let mut resolved_targets = BTreeSet::new();
    for (index, item) in extracted.into_iter().enumerate() {
        let resolved_id = match item.target_node_id {
            Some(id) if id != source_node_id && live_nodes.contains_key(&id) => Some(id),
            Some(_) => None,
            None => title_matches
                .get(&normalize_title(&item.target_title))
                .and_then(Clone::clone),
        };
        if let Some(target_id) = resolved_id.as_ref() {
            resolved_targets.insert(target_id.clone());
        }
        sqlx::query(
            "INSERT INTO spaces_wikilinks(\
               id, space_id, source_node_id, target_node_id, target_title, target_title_norm, \
               alias, context_snippet, occurrence_index, updated_at\
             ) VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(space_id)
        .bind(source_node_id)
        .bind(&resolved_id)
        .bind(&item.target_title)
        .bind(normalize_title(&item.target_title))
        .bind(&item.alias)
        .bind(&item.context_snippet)
        .bind(index as i64)
        .bind(now)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    }

    reconcile_source_relations(tx, space_id, source_node_id, &resolved_targets, now).await
}

pub(crate) use super::lifecycle::{
    detach_deleted_nodes, reconcile_unresolved_for_titles, restore_for_nodes, transfer_to_space,
};

/// Removes any active `origin = 'wikilink'` `reference` edge for `(space_id, source_id, target_id)`
/// so an `asserted` `reference` edge can be created, updated, or restored without colliding on
/// `spaces_relations_unique_active`.
pub(crate) async fn clear_derived_for_pair(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    source_id: &str,
    target_id: &str,
) -> Result<(), String> {
    sqlx::query(
        "DELETE FROM spaces_relations \
         WHERE space_id = $1 AND source_id = $2 AND target_id = $3 \
           AND kind = 'reference' AND origin = 'wikilink' AND status <> 'invalidated'",
    )
    .bind(space_id)
    .bind(source_id)
    .bind(target_id)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(())
}

/// Ensures an active `origin = 'wikilink'` `reference` edge exists if no active `reference` edge
/// is present and `spaces_wikilinks` still backs `(space_id, source_id, target_id)` between live
/// semantic nodes (e.g. after revoking or changing the kind of an `asserted` `reference` edge).
pub(crate) async fn reconcile_derived_for_pair(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    source_id: &str,
    target_id: &str,
    now: i64,
) -> Result<(), String> {
    if source_id == target_id {
        return Ok(());
    }
    let backed: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_wikilinks w \
         JOIN spaces_semantic_nodes s ON s.id = w.source_node_id AND s.space_id = w.space_id \
         JOIN spaces_semantic_nodes t ON t.id = w.target_node_id AND t.space_id = w.space_id \
         WHERE w.space_id = $1 AND w.source_node_id = $2 AND w.target_node_id = $3",
    )
    .bind(space_id)
    .bind(source_id)
    .bind(target_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    if backed == 0 {
        return Ok(());
    }
    let existing: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_relations \
         WHERE space_id = $1 AND source_id = $2 AND target_id = $3 \
           AND kind = 'reference' AND status <> 'invalidated'",
    )
    .bind(space_id)
    .bind(source_id)
    .bind(target_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    if existing == 0 {
        insert_derived_relation(tx, space_id, source_id, target_id, now).await?;
    }
    Ok(())
}

pub(crate) async fn ensure_not_wikilink_relation(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    relation_id: &str,
) -> Result<(), String> {
    let origin: Option<String> = sqlx::query_scalar(
        "SELECT origin FROM spaces_relations WHERE id = $1 AND space_id = $2 AND status <> 'invalidated'",
    )
    .bind(relation_id)
    .bind(space_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    if origin.as_deref() == Some(RelationOrigin::Wikilink.as_str()) {
        return Err("This link is managed by a WikiLink in the source document. Edit the document to change or remove it.".into());
    }
    Ok(())
}

pub(super) async fn reconcile_source_relations(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    source_node_id: &str,
    resolved_targets: &BTreeSet<String>,
    now: i64,
) -> Result<(), String> {
    let existing = sqlx::query(
        "SELECT id, target_id, origin FROM spaces_relations \
         WHERE space_id = $1 AND source_id = $2 AND kind = 'reference' AND status <> 'invalidated'",
    )
    .bind(space_id)
    .bind(source_node_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;

    let mut covered_targets = BTreeSet::new();
    for row in existing {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let target_id: String = row.try_get("target_id").map_err(db::sql_error)?;
        let origin: String = row.try_get("origin").map_err(db::sql_error)?;
        if origin == RelationOrigin::Wikilink.as_str() && !resolved_targets.contains(&target_id) {
            sqlx::query("DELETE FROM spaces_relations WHERE id = $1")
                .bind(&id)
                .execute(&mut **tx)
                .await
                .map_err(db::sql_error)?;
        } else {
            covered_targets.insert(target_id);
        }
    }

    for target_id in resolved_targets {
        if !covered_targets.contains(target_id) {
            insert_derived_relation(tx, space_id, source_node_id, target_id, now).await?;
        }
    }
    Ok(())
}

async fn insert_derived_relation(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    source_id: &str,
    target_id: &str,
    now: i64,
) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO spaces_relations(\
           id, space_id, source_id, target_id, kind, origin, rationale, status, confidence, \
           actor_kind, actor_id, created_at, updated_at\
         ) VALUES($1, $2, $3, $4, $5, $6, '', 'active', NULL, 'system', NULL, $7, $7)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(space_id)
    .bind(source_id)
    .bind(target_id)
    .bind(RelationKind::Reference.as_str())
    .bind(RelationOrigin::Wikilink.as_str())
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(())
}

pub(super) async fn load_semantic_nodes(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
) -> Result<HashMap<String, String>, String> {
    let rows = sqlx::query(
        "SELECT id, COALESCE(json_extract(data, '$.title'), '') AS title \
         FROM spaces_semantic_nodes WHERE space_id = $1",
    )
    .bind(space_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut map = HashMap::with_capacity(rows.len());
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let title: String = row.try_get("title").map_err(db::sql_error)?;
        map.insert(id, normalize_title(&title));
    }
    Ok(map)
}
