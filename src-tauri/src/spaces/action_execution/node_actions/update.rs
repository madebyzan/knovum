use serde_json::{json, Value};
use sqlx::{Row, Sqlite, Transaction};

use super::{
    update_body::{prepare_markdown_update, prepare_note_update, sync_markdown_grounding},
    validate_text, MAX_TITLE_UTF16,
};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        action_execution::structure_actions,
        actions::catalog::parameters::UpdateNodeParameters,
        authorization::Principal,
        db,
        ingestion::contracts::sanitize_tags,
        knowledge::events::EventActor,
        nodes,
        queries::knowledge_projection::load_single_node_membership,
        structure::node_updates::{self, NodeContentChange},
    },
};

struct LoadedNode {
    id: String,
    kind: String,
    before: Value,
}

pub(crate) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    run_id: Option<&str>,
    space_id: &str,
    parameters: &Value,
    now: i64,
) -> Result<Value, AppError> {
    let input: UpdateNodeParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    validate_shape(&input)?;
    let node = load_target_node(tx, space_id, &input).await?;
    let mutates_payload = has_payload_mutation(&input);

    let membership = load_single_node_membership(tx, space_id, &node.id).await?;
    let currently_locked = membership.locked;
    if mutates_payload && currently_locked && input.locked != Some(false) {
        return Err(AppError::invalid(format!(
            "node-locked: node {} is locked; unlock it before editing its content or metadata",
            node.id
        )));
    }

    let mut edit_revision = None;
    if input.locked == Some(false) && currently_locked {
        edit_revision =
            structure_actions::set_content_node_lock(tx, space_id, &node.id, false).await?;
    }

    let mut after = node.before.clone();
    let is_object_node = node
        .before
        .get("objectTypeId")
        .and_then(Value::as_str)
        .is_some();
    if mutates_payload {
        let markdown_update = if node.kind == "markdown" && !is_object_node {
            Some(
                prepare_markdown_update(
                    tx,
                    space_id,
                    run_id,
                    &node.id,
                    &node.before,
                    &input,
                    &mut after,
                )
                .await?,
            )
        } else if node.kind == "note" && !is_object_node {
            prepare_note_update(&node.before, &input, &mut after)?;
            None
        } else {
            prepare_generic_metadata_update(&input, &mut after)?;
            None
        };

        apply_tag_updates(&input, &mut after)?;

        crate::spaces::knowledge::validation::normalize_node(tx, space_id, &node.kind, &mut after)
            .await?;
        let actor = EventActor::new(principal.kind.event_actor_kind(), Some(&principal.id));
        node_updates::update_many_in_transaction(
            tx,
            space_id,
            &[NodeContentChange {
                id: node.id.clone(),
                expected_content: node.before,
                data: after.clone(),
                source_chunks: None,
            }],
            actor,
            now,
        )
        .await?;
        nodes::touch_updated_at(tx, space_id, now).await?;

        if let Some(update) = markdown_update {
            sync_markdown_grounding(tx, space_id, run_id, &node.id, &after, update, now).await?;
        }
    }

    if input.locked == Some(true) {
        if let Some(rev) =
            structure_actions::set_content_node_lock(tx, space_id, &node.id, true).await?
        {
            edit_revision = Some(rev);
        }
    }

    let final_locked = input.locked.unwrap_or(currently_locked);
    let mut receipt = json!({
        "nodeId": node.id,
        "kind": node.kind,
        "knowledgeRevision": after["knowledgeRevision"],
        "locked": final_locked,
        "principal": {"kind": principal.kind, "id": principal.id},
    });
    if let Some(rev) = edit_revision {
        receipt["editRevision"] = Value::from(rev);
    }
    Ok(receipt)
}

async fn load_target_node(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    input: &UpdateNodeParameters,
) -> Result<LoadedNode, AppError> {
    let node_id = input.node_id.trim();
    let row = sqlx::query(
        "SELECT kind, data FROM spaces_nodes WHERE space_id=$1 AND id=$2 AND deleted_at IS NULL",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?
    .ok_or_else(|| {
        AppError::invalid(format!(
            "node-unavailable: node {node_id} was not found in this Space"
        ))
    })?;
    let kind: String = row.try_get("kind").map_err(db::sql_error)?;
    if matches!(kind.as_str(), "credential" | "portal") {
        return Err(AppError::invalid(format!(
            "node-protected: {kind} node {node_id} cannot be updated through update-node"
        )));
    }
    let encoded: String = row.try_get("data").map_err(db::sql_error)?;
    let before: Value = serde_json::from_str(&encoded).map_err(db::json_error)?;

    let mutates_body = input.content.is_some() || input.edits.is_some();
    let is_object_node = before.get("objectTypeId").and_then(Value::as_str).is_some();
    if mutates_body && ((kind != "markdown" && kind != "note") || is_object_node) {
        return Err(AppError::invalid(format!(
            "node-content-not-editable: body content/edits only apply to markdown and note nodes (got '{kind}'); metadata updates (title, tags, locked) are supported on any node kind"
        )));
    }

    let current_revision = before
        .get("knowledgeRevision")
        .and_then(Value::as_str)
        .unwrap_or("");
    if let Some(expected) = input
        .expected_knowledge_revision
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        if current_revision != expected {
            return Err(AppError::new(
                crate::foundation::app_error::AppErrorCode::NodeContentStale,
                format!(
                    "Space node {node_id} changed before this edit was saved (expected {expected}, current {current_revision})"
                ),
            ));
        }
    } else if has_payload_mutation(input) {
        return Err(AppError::invalid(
            "update-node requires expectedKnowledgeRevision when modifying title, tags, or body",
        ));
    }

    Ok(LoadedNode {
        id: node_id.to_owned(),
        kind,
        before,
    })
}

fn prepare_generic_metadata_update(
    input: &UpdateNodeParameters,
    after: &mut Value,
) -> Result<(), AppError> {
    if let Some(raw_title) = input.title.as_deref() {
        let valid = validate_text("update-node", raw_title, "title", MAX_TITLE_UTF16)?;
        let object = after.as_object_mut().ok_or("Node payload is invalid")?;
        object.insert("title".into(), valid.into());
    }
    Ok(())
}

fn apply_tag_updates(input: &UpdateNodeParameters, after: &mut Value) -> Result<(), AppError> {
    if input.set_tags.is_none() && input.add_tags.is_none() && input.remove_tags.is_none() {
        return Ok(());
    }
    let object = after.as_object_mut().ok_or("Node payload is invalid")?;
    let next_tags = if let Some(ref set_tags) = input.set_tags {
        sanitize_tags(set_tags)?
    } else {
        let mut current: Vec<String> = object
            .get("tags")
            .and_then(Value::as_array)
            .map(|items| {
                items
                    .iter()
                    .filter_map(Value::as_str)
                    .map(str::trim)
                    .filter(|t| !t.is_empty())
                    .map(str::to_owned)
                    .collect()
            })
            .unwrap_or_default();
        if let Some(ref remove_tags) = input.remove_tags {
            let remove_set: std::collections::HashSet<&str> = remove_tags
                .iter()
                .map(String::as_str)
                .map(str::trim)
                .filter(|t| !t.is_empty())
                .collect();
            current.retain(|tag| !remove_set.contains(tag.as_str()));
        }
        if let Some(ref add_tags) = input.add_tags {
            current.extend(add_tags.iter().cloned());
        }
        sanitize_tags(&current)?
    };
    if next_tags.is_empty() {
        object.remove("tags");
    } else {
        object.insert("tags".into(), json!(next_tags));
    }
    Ok(())
}

fn has_payload_mutation(input: &UpdateNodeParameters) -> bool {
    input.title.is_some()
        || input.content.is_some()
        || input.edits.is_some()
        || input.add_tags.is_some()
        || input.remove_tags.is_some()
        || input.set_tags.is_some()
}

fn validate_shape(input: &UpdateNodeParameters) -> Result<(), AppError> {
    if input.node_id.trim().is_empty() {
        return Err(AppError::invalid("update-node requires nodeId"));
    }
    if input.content.is_some() && input.edits.is_some() {
        return Err(AppError::invalid(
            "update-node accepts either content or edits, not both",
        ));
    }
    if input.set_tags.is_some() && (input.add_tags.is_some() || input.remove_tags.is_some()) {
        return Err(AppError::invalid(
            "update-node accepts either setTags or addTags/removeTags, not both",
        ));
    }
    if !has_payload_mutation(input) && input.locked.is_none() {
        return Err(AppError::invalid(
            "update-node requires at least one of title, content, edits, addTags, removeTags, setTags, or locked",
        ));
    }
    Ok(())
}
