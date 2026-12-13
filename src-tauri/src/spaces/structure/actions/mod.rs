mod groups;
mod reparent;
mod sections;

use std::collections::{HashMap, HashSet};

use sqlx::{Sqlite, Transaction};

use crate::{
    foundation::app_error::AppError,
    spaces::{
        db,
        structure::{
            edit_contract::SpaceEditCommand,
            history, planner,
            repository::{self, SpaceStructureSnapshot},
            StructureNode,
        },
    },
};

pub(crate) use groups::{arrange_nodes, create_group, dissolve_group, update_group};
use reparent::{move_structure_nodes_to_root, place_structure_nodes_into_section};
pub(crate) use sections::{
    create_section, dissolve_section, move_nodes_to_section, update_section,
};

pub(super) fn trim_title(action: &str, raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid(format!(
            "{action} requires non-empty title"
        )));
    }
    if trimmed.encode_utf16().count() > 512 {
        return Err(AppError::invalid(format!(
            "{action} title exceeds maximum of 512 characters"
        )));
    }
    Ok(trimmed.to_owned())
}

pub(super) async fn resolve_domain_node_ids(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    snapshot: &SpaceStructureSnapshot,
    action: &str,
    raw_ids: &[String],
) -> Result<Vec<(String, String)>, AppError> {
    let mut seen = HashSet::with_capacity(raw_ids.len());
    let mut node_ids = Vec::with_capacity(raw_ids.len());
    for raw in raw_ids {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err(AppError::invalid(format!(
                "{action} requires non-empty nodeIds"
            )));
        }
        if seen.insert(trimmed.to_owned()) {
            node_ids.push(trimmed.to_owned());
        }
    }
    if node_ids.is_empty() {
        return Err(AppError::invalid(format!(
            "{action} requires at least one nodeId"
        )));
    }
    let structure_by_node: HashMap<&str, &str> = snapshot
        .structure
        .iter()
        .filter_map(|node| match node {
            StructureNode::Content { id, node_id, .. } => Some((node_id.as_str(), id.as_str())),
            _ => None,
        })
        .collect();
    let visible: HashSet<String> = sqlx::query_scalar(
        "SELECT id FROM spaces_nodes \
         WHERE space_id=$1 AND deleted_at IS NULL AND kind NOT IN ('credential','portal') \
           AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(&node_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?
    .into_iter()
    .collect();

    let mut pairs = Vec::with_capacity(node_ids.len());
    for node_id in node_ids {
        if !visible.contains(&node_id) {
            return Err(AppError::invalid(format!(
                "node-unavailable: node {node_id} was not found in this Space"
            )));
        }
        let structure_id = structure_by_node.get(node_id.as_str()).ok_or_else(|| {
            AppError::invalid(format!(
                "node-unavailable: node {node_id} is not present in the Space structure"
            ))
        })?;
        pairs.push((node_id, (*structure_id).to_owned()));
    }
    Ok(pairs)
}

pub(super) fn require_section<'a>(
    snapshot: &'a SpaceStructureSnapshot,
    section_id: &str,
) -> Result<&'a StructureNode, AppError> {
    snapshot
        .structure
        .iter()
        .find(|node| matches!(node, StructureNode::Section { id, .. } if id == section_id))
        .ok_or_else(|| {
            AppError::invalid(format!(
                "section-unavailable: Section {section_id} was not found in this Space"
            ))
        })
}

pub(super) fn require_group<'a>(
    snapshot: &'a SpaceStructureSnapshot,
    group_id: &str,
) -> Result<&'a StructureNode, AppError> {
    snapshot
        .structure
        .iter()
        .find(|node| matches!(node, StructureNode::Group { id, .. } if id == group_id))
        .ok_or_else(|| {
            AppError::invalid(format!(
                "group-unavailable: Group {group_id} was not found in this Space"
            ))
        })
}

pub(super) async fn commit_snapshot(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    revision: i64,
    before: &history::HistoryState,
    snapshot: &mut SpaceStructureSnapshot,
) -> Result<i64, AppError> {
    let edit_revision =
        repository::save_in_transaction(tx, space_id, revision, None, snapshot).await?;
    let after = history::capture(tx, space_id, snapshot).await?;
    history::record(tx, space_id, before, &after).await?;
    Ok(edit_revision)
}

/// Toggles the canvas lock flag on a single content node by domain `node_id` (preserving Undo).
/// Returns `Ok(None)` when the node's own lock state already matches `locked` (avoiding no-op revisions).
pub(crate) async fn set_content_node_lock(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    node_id: &str,
    locked: bool,
) -> Result<Option<i64>, AppError> {
    let (mut snapshot, revision) = repository::load_in_transaction(tx, space_id).await?;
    let (sid, own_locked) = snapshot
        .structure
        .iter()
        .find_map(|node| match node {
            StructureNode::Content {
                id,
                node_id: candidate,
                locked: is_locked,
                ..
            } if candidate == node_id => Some((id.clone(), *is_locked)),
            _ => None,
        })
        .ok_or_else(|| {
            AppError::invalid(format!(
                "node-unavailable: node {node_id} is not present in the Space structure"
            ))
        })?;
    if own_locked == locked {
        return Ok(None);
    }
    let before = history::capture(tx, space_id, &snapshot).await?;
    planner::plan(
        &SpaceEditCommand::StructureSetLock {
            root_ids: vec![sid],
            locked,
        },
        &mut snapshot,
    )?;
    commit_snapshot(tx, space_id, revision, &before, &mut snapshot)
        .await
        .map(Some)
}

pub(super) fn collect_descendant_domain_nodes(
    snapshot: &SpaceStructureSnapshot,
    container_id: &str,
) -> Vec<String> {
    let mut visited = HashSet::from([container_id]);
    let mut changed = true;
    while changed {
        changed = false;
        for node in &snapshot.structure {
            if let Some(pid) = node.parent_id() {
                if visited.contains(pid) && visited.insert(node.id()) {
                    changed = true;
                }
            }
        }
    }
    snapshot
        .structure
        .iter()
        .filter_map(|node| match node {
            StructureNode::Content { id, node_id, .. } if visited.contains(id.as_str()) => {
                Some(node_id.clone())
            }
            _ => None,
        })
        .collect()
}

#[cfg(test)]
mod tests;
