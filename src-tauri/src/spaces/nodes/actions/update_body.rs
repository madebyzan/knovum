use serde_json::Value;
use sqlx::{Sqlite, Transaction};

use super::{
    combined_sources, link_derives_from, markdown, note, text_edits, validate_text, MAX_TITLE_UTF16,
};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::UpdateNodeParameters,
        derivation::grounded_document::persistence::{
            self as grounded_persistence, AgentGroundedDocument,
        },
        knowledge::grounding,
    },
};

pub(super) enum MarkdownGrounding {
    None,
    PreserveExisting,
    Reground {
        cited_node_ids: Vec<String>,
        citations: Vec<Value>,
    },
}

pub(super) struct PreparedMarkdownUpdate {
    pub(super) embedded_node_ids: Vec<String>,
    pub(super) grounding: MarkdownGrounding,
}

pub(super) async fn prepare_markdown_update(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    run_id: Option<&str>,
    node_id: &str,
    before: &Value,
    input: &UpdateNodeParameters,
    after: &mut Value,
) -> Result<PreparedMarkdownUpdate, AppError> {
    let title = match input.title.as_deref() {
        Some(raw) => {
            let valid = validate_text("update-node", raw, "title", MAX_TITLE_UTF16)?;
            markdown::clean_title("update-node", valid)?
        }
        None => before
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_owned(),
    };
    let current_body = before.get("text").and_then(Value::as_str).unwrap_or("");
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
            let linked =
                markdown::resolve_node_links(tx, space_id, "update-node", &rewritten).await?;
            embedded_node_ids = embedded;
            let has_existing = grounded_persistence::has_grounded_document(tx, node_id).await?;
            let is_targeted_edit = input.edits.is_some();
            if has_existing && is_targeted_edit {
                grounding = MarkdownGrounding::PreserveExisting;
                Some(linked)
            } else if let Some(run_id) = run_id {
                let finalized =
                    grounding::finalize_run_citations(tx, space_id, run_id, &linked, Some(node_id))
                        .await?;
                if !finalized.citations.is_empty() {
                    grounding = MarkdownGrounding::Reground {
                        cited_node_ids: finalized.cited_node_ids,
                        citations: finalized.citations,
                    };
                    Some(finalized.text)
                } else if has_existing {
                    grounding = MarkdownGrounding::PreserveExisting;
                    Some(linked)
                } else {
                    Some(finalized.text)
                }
            } else {
                if has_existing {
                    grounding = MarkdownGrounding::PreserveExisting;
                }
                Some(linked)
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
        object.remove("tiptapContent");
    }
    Ok(PreparedMarkdownUpdate {
        embedded_node_ids,
        grounding,
    })
}

pub(super) fn prepare_note_update(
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

pub(super) async fn sync_markdown_grounding(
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
