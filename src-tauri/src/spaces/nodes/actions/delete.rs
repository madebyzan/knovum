use std::collections::{HashMap, HashSet};

use serde_json::{json, Value};
use sqlx::{Row, Sqlite, Transaction};

use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::DeleteNodesParameters,
        authorization::Principal,
        db,
        structure::{
            self,
            edit_contract::{ExecuteSpaceEditRequest, SpaceEditCommand},
        },
    },
};

pub(crate) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    invocation_id: &str,
    space_id: &str,
    parameters: &Value,
) -> Result<Value, AppError> {
    let input: DeleteNodesParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let (node_ids, root_ids, expected_edit_revision) =
        resolve_content_structure_ids(tx, space_id, "delete-nodes", &input.node_ids).await?;

    let receipt = structure::commands::execute_in_transaction_with_actor(
        tx,
        ExecuteSpaceEditRequest {
            space_id: space_id.to_owned(),
            mutation_id: invocation_id.to_owned(),
            expected_edit_revision,
            command: SpaceEditCommand::StructureDeleteSubtrees { root_ids },
        },
        crate::spaces::knowledge::events::EventActor::new(
            principal.kind.event_actor_kind(),
            Some(&principal.id),
        ),
    )
    .await?;

    Ok(json!({
        "deletedNodeIds": node_ids,
        "editRevision": receipt.applied_at_revision,
        "principal": {"kind": principal.kind, "id": principal.id},
    }))
}

/// Deduplicates and validates domain `nodeIds` in `space_id`, returning `(node_ids, structure_ids, edit_revision)`
/// using lightweight targeted queries rather than loading the full Space structure snapshot.
pub(super) async fn resolve_content_structure_ids(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    action: &str,
    raw_ids: &[String],
) -> Result<(Vec<String>, Vec<String>, i64), AppError> {
    let node_ids = deduplicate_node_ids(action, raw_ids)?;
    let edit_revision: i64 =
        sqlx::query_scalar("SELECT revision FROM spaces_edit_state WHERE space_id=$1")
            .bind(space_id)
            .fetch_optional(&mut **tx)
            .await
            .map_err(db::sql_error)?
            .ok_or_else(|| {
                AppError::invalid(format!("space-unavailable: Space {space_id} was not found"))
            })?;

    let node_rows = sqlx::query(
        "SELECT id, kind FROM spaces_nodes \
         WHERE space_id=$1 AND deleted_at IS NULL \
           AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(&node_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut kind_by_id = HashMap::with_capacity(node_rows.len());
    for row in node_rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let kind: String = row.try_get("kind").map_err(db::sql_error)?;
        kind_by_id.insert(id, kind);
    }

    let structure_rows = sqlx::query(
        "SELECT id, node_id FROM spaces_structure_nodes \
         WHERE space_id=$1 AND kind='content' AND deleted_at IS NULL \
           AND node_id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(&node_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut structure_by_node = HashMap::with_capacity(structure_rows.len());
    for row in structure_rows {
        let sid: String = row.try_get("id").map_err(db::sql_error)?;
        let nid: Option<String> = row.try_get("node_id").map_err(db::sql_error)?;
        if let Some(nid) = nid {
            structure_by_node.insert(nid, sid);
        }
    }

    let mut structure_ids = Vec::with_capacity(node_ids.len());
    for node_id in &node_ids {
        let Some(kind) = kind_by_id.get(node_id) else {
            return Err(AppError::invalid(format!(
                "node-unavailable: node {node_id} was not found in this Space"
            )));
        };
        if matches!(kind.as_str(), "credential" | "portal") {
            return Err(AppError::invalid(format!(
                "node-protected: {kind} node {node_id} cannot be modified through {action}"
            )));
        }
        let sid = structure_by_node.get(node_id).ok_or_else(|| {
            AppError::invalid(format!(
                "node-unavailable: node {node_id} is not present in the Space structure"
            ))
        })?;
        structure_ids.push(sid.clone());
    }
    Ok((node_ids, structure_ids, edit_revision))
}

fn deduplicate_node_ids(action: &str, raw_ids: &[String]) -> Result<Vec<String>, AppError> {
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
    Ok(node_ids)
}
