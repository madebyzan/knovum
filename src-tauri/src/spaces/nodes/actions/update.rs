use serde_json::{json, Value};
use sqlx::{Row, Sqlite, Transaction};

use super::{
    combined_sources, link_derives_from, markdown, note, text_edits, validate_text, MAX_TITLE_UTF16,
};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::UpdateNodeParameters,
        authorization::Principal,
        db,
        derivation::grounded_document::persistence::{
            self as grounded_persistence, AgentGroundedDocument,
        },
        knowledge::{events::EventActor, grounding},
        nodes::{self, contracts::NodeContentChange},
    },
};

struct EditableNode {
    id: String,
    kind: String,
    before: Value,
}

enum MarkdownGrounding {
    None,
    PreserveExisting,
    Reground {
        cited_node_ids: Vec<String>,
        citations: Vec<Value>,
    },
}

struct PreparedMarkdownUpdate {
    embedded_node_ids: Vec<String>,
    grounding: MarkdownGrounding,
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
    let node = load_editable_node(tx, space_id, &input).await?;
    let mut after = node.before.clone();

    let markdown_update = if node.kind == "markdown" {
        Some(prepare_markdown_update(tx, space_id, run_id, &node, &input, &mut after).await?)
    } else {
        prepare_note_update(&node.before, &input, &mut after)?;
        None
    };

    crate::spaces::knowledge::validation::normalize_node(tx, space_id, &node.kind, &mut after)
        .await?;
    let actor = EventActor::new(principal.kind.event_actor_kind(), Some(&principal.id));
    nodes::update_many_in_transaction(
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

    Ok(json!({
        "nodeId": node.id,
        "kind": node.kind,
        "knowledgeRevision": after["knowledgeRevision"],
        "principal": {"kind": principal.kind, "id": principal.id},
    }))
}

async fn load_editable_node(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    input: &UpdateNodeParameters,
) -> Result<EditableNode, AppError> {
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
    if kind != "markdown" && kind != "note" {
        return Err(AppError::invalid(format!(
            "node-not-editable: update-node only edits markdown and note nodes (got '{kind}'); use commit-knowledge-changes for structured knowledge objects"
        )));
    }
    let encoded: String = row.try_get("data").map_err(db::sql_error)?;
    let before: Value = serde_json::from_str(&encoded).map_err(db::json_error)?;
    if before.get("objectTypeId").is_some() {
        return Err(AppError::invalid(
            "node-not-editable: structured knowledge objects must be updated via commit-knowledge-changes",
        ));
    }
    let current_revision = before
        .get("knowledgeRevision")
        .and_then(Value::as_str)
        .unwrap_or("");
    if current_revision != input.expected_knowledge_revision.trim() {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::NodeContentStale,
            format!(
                "Space node {node_id} changed before this edit was saved (expected {}, current {})",
                input.expected_knowledge_revision.trim(),
                current_revision
            ),
        ));
    }
    Ok(EditableNode {
        id: node_id.to_owned(),
        kind,
        before,
    })
}

async fn prepare_markdown_update(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    run_id: Option<&str>,
    node: &EditableNode,
    input: &UpdateNodeParameters,
    after: &mut Value,
) -> Result<PreparedMarkdownUpdate, AppError> {
    let title = match input.title.as_deref() {
        Some(raw) => {
            let valid = validate_text("update-node", raw, "title", MAX_TITLE_UTF16)?;
            markdown::clean_title("update-node", valid)?
        }
        None => node
            .before
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_owned(),
    };
    let current_body = node
        .before
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or("");
    let updated_body = text_edits::resolve_body(
        current_body,
        input.content.as_deref(),
        input.edits.as_deref(),
        Some(&title),
    )?;
    let mut embedded_node_ids = Vec::new();
    let mut grounding = MarkdownGrounding::None;
    let final_body = match updated_body {
        Some(body) => {
            let (rewritten, embedded) =
                markdown::resolve_embedded_media(tx, space_id, "update-node", &body).await?;
            embedded_node_ids = embedded;
            let has_existing = grounded_persistence::has_grounded_document(tx, &node.id).await?;
            let is_targeted_edit = input.edits.is_some();
            // Surgical `edits` on an already-grounded document operate strictly in that document's
            // existing `[C1]..[CM]` citation namespace so unrelated passages read in this Run can
            // never hijack or erase untouched citations.
            if has_existing && is_targeted_edit {
                grounding = MarkdownGrounding::PreserveExisting;
                Some(rewritten)
            } else if let Some(run_id) = run_id {
                let finalized = grounding::finalize_run_citations(
                    tx,
                    space_id,
                    run_id,
                    &rewritten,
                    Some(&node.id),
                )
                .await?;
                if !finalized.citations.is_empty() {
                    grounding = MarkdownGrounding::Reground {
                        cited_node_ids: finalized.cited_node_ids,
                        citations: finalized.citations,
                    };
                    Some(finalized.text)
                } else if has_existing {
                    grounding = MarkdownGrounding::PreserveExisting;
                    Some(rewritten)
                } else {
                    Some(finalized.text)
                }
            } else {
                if has_existing {
                    grounding = MarkdownGrounding::PreserveExisting;
                }
                Some(rewritten)
            }
        }
        None => None,
    };
    let object = after
        .as_object_mut()
        .ok_or("Markdown node payload is invalid")?;
    if input.title.is_some() {
        object.insert("title".into(), title.into());
    }
    if let Some(text) = final_body {
        object.insert("text".into(), text.into());
        // Clear any cached Tiptap AST so the editor and exporter re-parse the updated Markdown.
        object.remove("tiptapContent");
    }
    Ok(PreparedMarkdownUpdate {
        embedded_node_ids,
        grounding,
    })
}

fn prepare_note_update(
    before: &Value,
    input: &UpdateNodeParameters,
    after: &mut Value,
) -> Result<(), AppError> {
    let current_body = before
        .get("plainText")
        .and_then(Value::as_str)
        .unwrap_or("");
    let updated_body = text_edits::resolve_body(
        current_body,
        input.content.as_deref(),
        input.edits.as_deref(),
        None,
    )?;
    let object = after
        .as_object_mut()
        .ok_or("Note node payload is invalid")?;
    if let Some(raw_title) = input.title.as_deref() {
        let valid = validate_text("update-node", raw_title, "title", MAX_TITLE_UTF16)?;
        object.insert("title".into(), valid.into());
    }
    if let Some(plain_text) = updated_body {
        object.insert("plainText".into(), plain_text.clone().into());
        object.insert("tiptapContent".into(), note::tiptap_document(&plain_text));
    }
    Ok(())
}

async fn sync_markdown_grounding(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    run_id: Option<&str>,
    node_id: &str,
    after: &Value,
    update: PreparedMarkdownUpdate,
    now: i64,
) -> Result<(), AppError> {
    match update.grounding {
        MarkdownGrounding::Reground {
            cited_node_ids,
            citations,
        } => {
            link_derives_from(
                tx,
                space_id,
                node_id,
                &update.embedded_node_ids,
                &cited_node_ids,
                now,
            )
            .await?;
            if let (Some(run_id), true) = (run_id, !cited_node_ids.is_empty()) {
                let sources = combined_sources(&cited_node_ids, &update.embedded_node_ids);
                grounded_persistence::save_agent_document(
                    tx,
                    AgentGroundedDocument {
                        space_id,
                        output_node_id: node_id,
                        run_id,
                        source_node_ids: &sources,
                        citations: &citations,
                        now,
                    },
                )
                .await?;
            }
        }
        MarkdownGrounding::PreserveExisting => {
            link_derives_from(tx, space_id, node_id, &update.embedded_node_ids, &[], now).await?;
            if let Some(text) = after.get("text").and_then(Value::as_str) {
                grounded_persistence::sync_preserved_citations(tx, node_id, text).await?;
            }
        }
        MarkdownGrounding::None => {
            link_derives_from(tx, space_id, node_id, &update.embedded_node_ids, &[], now).await?;
        }
    }
    Ok(())
}

fn validate_shape(input: &UpdateNodeParameters) -> Result<(), AppError> {
    if input.node_id.trim().is_empty() {
        return Err(AppError::invalid("update-node requires nodeId"));
    }
    if input.expected_knowledge_revision.trim().is_empty() {
        return Err(AppError::invalid(
            "update-node requires expectedKnowledgeRevision",
        ));
    }
    if input.content.is_some() && input.edits.is_some() {
        return Err(AppError::invalid(
            "update-node accepts either content or edits, not both",
        ));
    }
    if input.title.is_none() && input.content.is_none() && input.edits.is_none() {
        return Err(AppError::invalid(
            "update-node requires at least one of title, content, or edits",
        ));
    }
    Ok(())
}
