use std::collections::{HashMap, HashSet};

use sqlx::{Row, Sqlite, Transaction};

use super::super::contracts::{RelationStyle, StructureLayout, StructureNode};
use super::{rows, SpaceStructureSnapshot};
use crate::spaces::db;

pub(super) async fn persist_snapshot(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    previous: Option<&SpaceStructureSnapshot>,
    snapshot: &SpaceStructureSnapshot,
) -> Result<(), String> {
    let structure_ids = snapshot
        .structure
        .iter()
        .map(StructureNode::id)
        .collect::<Vec<_>>();
    let existing = existing_structure(tx, space_id, &structure_ids).await?;
    for structure_node in &snapshot.structure {
        if let Some((current, _deleted)) = existing.get(structure_node.id()) {
            if current.kind_name() != structure_node.kind_name() {
                return Err(format!(
                    "Structure node ID cannot be reused or change kind: {}",
                    structure_node.id()
                ));
            }
            if let StructureNode::Content {
                node_id: requested, ..
            } = structure_node
            {
                if !matches!(current, StructureNode::Content { node_id, .. } if node_id == requested)
                {
                    return Err(format!(
                        "Content reference cannot change for structure_node: {}",
                        structure_node.id()
                    ));
                }
            }
        }
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    let moving_ids = snapshot
        .structure
        .iter()
        .filter(|node| {
            existing.get(node.id()).is_some_and(|(current, deleted)| {
                !deleted
                    && (current.parent_id() != node.parent_id() || current.order() != node.order())
            })
        })
        .map(StructureNode::id)
        .collect::<Vec<_>>();
    sqlx::query(
        "UPDATE spaces_structure_nodes SET deleted_at=$1 WHERE space_id=$2 AND deleted_at IS NULL \
         AND (id NOT IN (SELECT value FROM json_each($3)) OR id IN (SELECT value FROM json_each($4)))",
    )
    .bind(now)
    .bind(space_id)
    .bind(sqlx::types::Json(&structure_ids))
    .bind(sqlx::types::Json(&moving_ids))
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    for structure_node in &snapshot.structure {
        if !existing
            .get(structure_node.id())
            .is_some_and(|(current, deleted)| !deleted && current == structure_node)
        {
            rows::upsert_structure_node(tx, space_id, structure_node).await?;
        }
    }
    persist_layouts(
        tx,
        space_id,
        previous.map(|prev| prev.layouts.as_slice()),
        &snapshot.layouts,
    )
    .await?;
    persist_relation_styles(
        tx,
        space_id,
        previous.map(|prev| prev.relation_styles.as_slice()),
        &snapshot.relation_styles,
    )
    .await
}

async fn persist_layouts(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    previous: Option<&[StructureLayout]>,
    next: &[StructureLayout],
) -> Result<(), String> {
    let changed = match previous {
        Some(prev) => {
            let prev_by_id = prev
                .iter()
                .map(|layout| (layout.structure_node_id(), layout))
                .collect::<HashMap<_, _>>();
            next.iter()
                .filter(|layout| {
                    prev_by_id.get(layout.structure_node_id()).copied() != Some(*layout)
                })
                .collect::<Vec<_>>()
        }
        None => next.iter().collect::<Vec<_>>(),
    };
    if changed.is_empty() {
        return Ok(());
    }
    rows::write_layouts(tx, space_id, &changed).await
}

async fn persist_relation_styles(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    previous: Option<&[RelationStyle]>,
    next: &[RelationStyle],
) -> Result<(), String> {
    let Some(prev) = previous else {
        sqlx::query(
            "DELETE FROM spaces_relation_styles WHERE space_id=$1 AND relation_id NOT IN (SELECT value FROM json_each($2))",
        )
        .bind(space_id)
        .bind(sqlx::types::Json(
            next.iter().map(|style| &style.relation_id).collect::<Vec<_>>(),
        ))
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        return rows::write_relation_styles(tx, space_id, next).await;
    };
    let next_ids = next
        .iter()
        .map(|style| style.relation_id.as_str())
        .collect::<HashSet<_>>();
    let removed = prev
        .iter()
        .filter(|style| !next_ids.contains(style.relation_id.as_str()))
        .map(|style| style.relation_id.clone())
        .collect::<Vec<_>>();
    if !removed.is_empty() {
        rows::remove_relation_styles(tx, space_id, &removed).await?;
    }
    let prev_by_id = prev
        .iter()
        .map(|style| (style.relation_id.as_str(), style))
        .collect::<HashMap<_, _>>();
    let changed = next
        .iter()
        .filter(|style| prev_by_id.get(style.relation_id.as_str()).copied() != Some(*style))
        .cloned()
        .collect::<Vec<_>>();
    if changed.is_empty() {
        return Ok(());
    }
    rows::write_relation_styles(tx, space_id, &changed).await
}

async fn existing_structure(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    structure_ids: &[&str],
) -> Result<HashMap<String, (StructureNode, bool)>, String> {
    let rows = sqlx::query(
        "SELECT id,kind,node_id,parent_id,order_index,title,locked,deleted_at FROM spaces_structure_nodes \
         WHERE space_id=$1 AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(structure_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    rows.into_iter()
        .map(|row| {
            let deleted: Option<i64> = row.try_get("deleted_at").map_err(db::sql_error)?;
            let node = super::read::decode_structure_node(row)?;
            Ok((node.id().to_owned(), (node, deleted.is_some())))
        })
        .collect()
}
