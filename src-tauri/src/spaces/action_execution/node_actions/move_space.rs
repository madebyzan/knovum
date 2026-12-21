use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};

use super::delete::resolve_content_structure_ids;
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::MoveNodesToSpaceParameters,
        authorization::Principal,
        db,
        knowledge::events::EventActor,
        structure::selection_transfer::{
            contracts::{CrossSpaceDependencyPolicy, TransferSelectionRequest},
            transfer_selection_in_transaction, TransferOptions,
        },
    },
};

pub(crate) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    invocation_id: &str,
    source_space_id: &str,
    parameters: &Value,
    now: i64,
) -> Result<Value, AppError> {
    let input: MoveNodesToSpaceParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let target_space_id = input.target_space_id.trim().to_owned();
    if target_space_id.is_empty() {
        return Err(AppError::invalid(
            "move-nodes-to-space requires targetSpaceId",
        ));
    }
    if target_space_id == source_space_id {
        return Err(AppError::invalid(
            "move-nodes-to-space requires targetSpaceId to differ from the current Space",
        ));
    }
    let target_section_id = input
        .target_section_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);

    let (node_ids, root_structure_node_ids, source_revision) =
        resolve_content_structure_ids(tx, source_space_id, "move-nodes-to-space", &input.node_ids)
            .await?;

    let target_revision: i64 =
        sqlx::query_scalar("SELECT revision FROM spaces_edit_state WHERE space_id=$1")
            .bind(&target_space_id)
            .fetch_optional(&mut **tx)
            .await
            .map_err(db::sql_error)?
            .ok_or_else(|| {
                AppError::invalid(format!(
                    "space-unavailable: target Space {target_space_id} was not found"
                ))
            })?;

    if let Some(ref sec_id) = target_section_id {
        let valid_section: Option<i64> = sqlx::query_scalar(
            "SELECT 1 FROM spaces_structure_nodes \
             WHERE space_id=$1 AND id=$2 AND kind='section' AND deleted_at IS NULL",
        )
        .bind(&target_space_id)
        .bind(sec_id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(db::sql_error)?;
        if valid_section.is_none() {
            return Err(AppError::invalid(format!(
                "section-unavailable: target Section {sec_id} was not found in Space {target_space_id}"
            )));
        }
    }

    let target_order: i64 = if let Some(ref sec_id) = target_section_id {
        sqlx::query_scalar(
            "SELECT COUNT(*) FROM spaces_structure_nodes \
             WHERE space_id=$1 AND parent_id=$2 AND deleted_at IS NULL",
        )
        .bind(&target_space_id)
        .bind(sec_id)
        .fetch_one(&mut **tx)
        .await
        .map_err(db::sql_error)?
    } else {
        sqlx::query_scalar(
            "SELECT COUNT(*) FROM spaces_structure_nodes \
             WHERE space_id=$1 AND parent_id IS NULL AND deleted_at IS NULL",
        )
        .bind(&target_space_id)
        .fetch_one(&mut **tx)
        .await
        .map_err(db::sql_error)?
    };

    // Reposition transferred roots inside the single transfer transaction so target Space commits
    // in one revision (R + 1) with intact grouped Undo/Redo history and accurate principal actor.
    let transfer_receipt = transfer_selection_in_transaction(
        tx,
        TransferSelectionRequest {
            source_space_id: source_space_id.to_owned(),
            mutation_id: format!("action:{invocation_id}"),
            target_space_id: target_space_id.clone(),
            root_structure_node_ids,
            target_parent_id: target_section_id.clone(),
            target_order: target_order as u32,
            expected_source_edit_revision: source_revision,
            expected_target_edit_revision: target_revision,
            dependency_policy: CrossSpaceDependencyPolicy::RejectSplit,
        },
        &[],
        TransferOptions {
            actor: EventActor::new(principal.kind.event_actor_kind(), Some(&principal.id)),
            reposition_in_target: true,
        },
        now,
    )
    .await?;

    let mut receipt = json!({
        "sourceSpaceId": source_space_id,
        "targetSpaceId": target_space_id,
        "movedNodeIds": node_ids,
        "sourceEditRevision": transfer_receipt.source_edit_revision,
        "targetEditRevision": transfer_receipt.target_edit_revision,
        "principal": { "kind": principal.kind, "id": principal.id },
    });
    if let Some(sec_id) = target_section_id {
        receipt["targetSectionId"] = Value::String(sec_id);
    }
    Ok(receipt)
}
