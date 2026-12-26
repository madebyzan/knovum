use serde_json::Value;
use sqlx::{Sqlite, Transaction};

use super::ImmediateActionRequest;
use crate::foundation::app_error::AppError;

pub(super) fn handles(action_id: &str) -> bool {
    matches!(
        action_id,
        "create-node"
            | "update-node"
            | "delete-nodes"
            | "move-nodes-to-space"
            | "capture-webpage"
            | "import-resource"
            | "create-section"
            | "update-section"
            | "dissolve-section"
            | "move-nodes-to-section"
            | "create-group"
            | "update-group"
            | "dissolve-group"
            | "arrange-nodes"
            | "review-provenance"
            | "commit-knowledge-changes"
    )
}

pub(super) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    request: ImmediateActionRequest<'_>,
) -> Result<Value, AppError> {
    let ImmediateActionRequest {
        app,
        principal,
        run_id,
        invocation_id,
        space_id,
        action_id,
        parameters,
        pre_tx,
        now,
    } = request;
    match action_id {
        "create-node" => {
            crate::spaces::action_execution::node_actions::create::execute(
                tx,
                app,
                principal,
                run_id,
                space_id,
                parameters,
                pre_tx.prepared_capture,
                now,
            )
            .await
        }
        "update-node" => {
            crate::spaces::action_execution::node_actions::update::execute(
                tx, principal, run_id, space_id, parameters, now,
            )
            .await
        }
        "delete-nodes" => {
            crate::spaces::action_execution::node_actions::delete::execute(
                tx,
                principal,
                invocation_id,
                space_id,
                parameters,
            )
            .await
        }
        "move-nodes-to-space" => {
            crate::spaces::action_execution::node_actions::move_space::execute(
                tx,
                principal,
                invocation_id,
                space_id,
                parameters,
                now,
            )
            .await
        }
        "capture-webpage" => {
            crate::spaces::action_execution::node_actions::capture_webpage::execute(
                tx, principal, space_id, parameters, now,
            )
            .await
        }
        "import-resource" => {
            crate::spaces::action_execution::node_actions::import_resource::execute(
                tx,
                app,
                principal,
                run_id,
                space_id,
                parameters,
                pre_tx.prepared_capture,
                now,
            )
            .await
        }
        "create-section" => {
            crate::spaces::action_execution::structure_actions::create_section(
                tx, principal, space_id, parameters,
            )
            .await
        }
        "update-section" => {
            crate::spaces::action_execution::structure_actions::update_section(
                tx, principal, space_id, parameters,
            )
            .await
        }
        "dissolve-section" => {
            crate::spaces::action_execution::structure_actions::dissolve_section(
                tx, principal, space_id, parameters,
            )
            .await
        }
        "move-nodes-to-section" => {
            crate::spaces::action_execution::structure_actions::move_nodes_to_section(
                tx, principal, space_id, parameters,
            )
            .await
        }
        "create-group" => {
            crate::spaces::action_execution::structure_actions::create_group(
                tx, principal, space_id, parameters,
            )
            .await
        }
        "update-group" => {
            crate::spaces::action_execution::structure_actions::update_group(
                tx, principal, space_id, parameters,
            )
            .await
        }
        "dissolve-group" => {
            crate::spaces::action_execution::structure_actions::dissolve_group(
                tx, principal, space_id, parameters,
            )
            .await
        }
        "arrange-nodes" => {
            crate::spaces::action_execution::structure_actions::arrange_nodes(
                tx, principal, space_id, parameters,
            )
            .await
        }
        "review-provenance" => {
            crate::spaces::knowledge::provenance::review::review_in_transaction(
                tx, principal, space_id, parameters, now,
            )
            .await
        }
        "commit-knowledge-changes" => {
            crate::spaces::action_execution::knowledge_commit::action::commit_changes(
                tx, principal, run_id, space_id, parameters, now,
            )
            .await
        }
        _ => Err("action-executor-unavailable: immediate Action has no registered handler".into()),
    }
}
