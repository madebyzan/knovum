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
            StructureNode,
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
    let node_ids = deduplicate_node_ids(&input.node_ids)?;

    let (snapshot, expected_edit_revision) =
        structure::repository::load_in_transaction(tx, space_id).await?;
    let structure_by_node: HashMap<&str, &str> = snapshot
        .structure
        .iter()
        .filter_map(|node| match node {
            StructureNode::Content { id, node_id, .. } => Some((node_id.as_str(), id.as_str())),
            _ => None,
        })
        .collect();

    let rows = sqlx::query(
        "SELECT id, kind FROM spaces_nodes \
         WHERE space_id=$1 AND deleted_at IS NULL \
           AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(&node_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut kind_by_id = HashMap::with_capacity(rows.len());
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let kind: String = row.try_get("kind").map_err(db::sql_error)?;
        kind_by_id.insert(id, kind);
    }

    let mut root_ids = Vec::with_capacity(node_ids.len());
    for node_id in &node_ids {
        let Some(kind) = kind_by_id.get(node_id) else {
            return Err(AppError::invalid(format!(
                "node-unavailable: node {node_id} was not found in this Space"
            )));
        };
        if matches!(kind.as_str(), "credential" | "portal") {
            return Err(AppError::invalid(format!(
                "node-protected: {kind} node {node_id} cannot be deleted through delete-nodes"
            )));
        }
        let structure_id = structure_by_node.get(node_id.as_str()).ok_or_else(|| {
            AppError::invalid(format!(
                "node-unavailable: node {node_id} is not present in the Space structure"
            ))
        })?;
        root_ids.push((*structure_id).to_owned());
    }

    let receipt = structure::commands::execute_in_transaction(
        tx,
        ExecuteSpaceEditRequest {
            space_id: space_id.to_owned(),
            mutation_id: invocation_id.to_owned(),
            expected_edit_revision,
            command: SpaceEditCommand::StructureDeleteSubtrees { root_ids },
        },
    )
    .await?;

    Ok(json!({
        "deletedNodeIds": node_ids,
        "editRevision": receipt.applied_at_revision,
        "principal": {"kind": principal.kind, "id": principal.id},
    }))
}

fn deduplicate_node_ids(raw_ids: &[String]) -> Result<Vec<String>, AppError> {
    let mut seen = HashSet::with_capacity(raw_ids.len());
    let mut node_ids = Vec::with_capacity(raw_ids.len());
    for raw in raw_ids {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err(AppError::invalid("delete-nodes requires non-empty nodeIds"));
        }
        if seen.insert(trimmed.to_owned()) {
            node_ids.push(trimmed.to_owned());
        }
    }
    if node_ids.is_empty() {
        return Err(AppError::invalid(
            "delete-nodes requires at least one nodeId",
        ));
    }
    Ok(node_ids)
}
