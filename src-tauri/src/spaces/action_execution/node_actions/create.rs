use std::collections::HashSet;

use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};
use tauri::AppHandle;

use super::{
    combined_sources, link_derives_from, markdown, note, validate_text, MAX_CONTENT_UTF16,
    MAX_TITLE_UTF16,
};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::{CreateNodeKind, CreateNodeParameters},
        authorization::Principal,
        db,
        derivation::{
            grounded_document::persistence::{self as grounded_persistence, AgentGroundedDocument},
            placement::{self, DerivedOutputs, SetMember},
        },
        ingestion::{
            media_payload::prepare_image_from_url,
            payload::{prepare_code, sanitize_tags, PreparedCapture},
        },
        nodes::{self, InsertNode},
        structure::{self, repository::SpaceStructureSnapshot, Size, SizingMode},
    },
};

struct PreparedNode {
    kind: &'static str,
    width: f64,
    height: f64,
    data: Value,
    embedded_node_ids: Vec<String>,
    cited_node_ids: Vec<String>,
    citations: Vec<Value>,
}

struct NodeGeometry {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    sizing_mode: SizingMode,
}

/// Pre-transaction asset preparation for `create-node` (`code` and `image`) so SQLite's write
/// lock is never held during remote image downloads or managed asset file writes.
pub(crate) async fn prepare_external_asset(
    app: &AppHandle,
    parameters: &Value,
) -> Result<Option<PreparedCapture>, AppError> {
    let input: CreateNodeParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    match input.kind {
        CreateNodeKind::Note | CreateNodeKind::Markdown => Ok(None),
        CreateNodeKind::Code => {
            let code = input
                .content
                .ok_or_else(|| AppError::invalid("create-node (code) requires content"))?;
            let language = input
                .language
                .ok_or_else(|| AppError::invalid("create-node (code) requires language"))?;
            let prepared =
                prepare_code(app, input.title.as_deref(), code, language, input.file_name).await?;
            Ok(Some(prepared))
        }
        CreateNodeKind::Image => {
            let image_url = input
                .image_url
                .ok_or_else(|| AppError::invalid("create-node (image) requires imageUrl"))?;
            let prepared =
                prepare_image_from_url(app, input.title.as_deref(), image_url, input.file_name)
                    .await?;
            Ok(Some(prepared))
        }
    }
}

#[allow(clippy::too_many_arguments)]
pub(crate) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    app: Option<&AppHandle>,
    principal: &Principal,
    run_id: Option<&str>,
    space_id: &str,
    parameters: &Value,
    pre_prepared: Option<PreparedCapture>,
    now: i64,
) -> Result<Value, AppError> {
    let input: CreateNodeParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let clean_tags = match input.tags.as_deref() {
        Some(tags) => sanitize_tags(tags)?,
        None => Vec::new(),
    };
    let section_id = input
        .section_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);

    let mut prepared = match input.kind {
        CreateNodeKind::Note => {
            let raw_title = input
                .title
                .as_deref()
                .ok_or_else(|| AppError::invalid("create-node (note) requires title"))?;
            let raw_content = input
                .content
                .as_deref()
                .ok_or_else(|| AppError::invalid("create-node (note) requires content"))?;
            let title = validate_text("create-node", raw_title, "title", MAX_TITLE_UTF16)?;
            let content = validate_text("create-node", raw_content, "content", MAX_CONTENT_UTF16)?;
            PreparedNode {
                kind: "note",
                width: 320.0,
                height: 220.0,
                data: note::payload(title, content),
                embedded_node_ids: Vec::new(),
                cited_node_ids: Vec::new(),
                citations: Vec::new(),
            }
        }
        CreateNodeKind::Markdown => {
            let raw_title = input
                .title
                .as_deref()
                .ok_or_else(|| AppError::invalid("create-node (markdown) requires title"))?;
            let raw_content = input
                .content
                .as_deref()
                .ok_or_else(|| AppError::invalid("create-node (markdown) requires content"))?;
            let title = validate_text("create-node", raw_title, "title", MAX_TITLE_UTF16)?;
            let content = validate_text("create-node", raw_content, "content", MAX_CONTENT_UTF16)?;
            let doc = markdown::prepare_new(tx, space_id, run_id, title, content).await?;
            PreparedNode {
                kind: "markdown",
                width: 260.0,
                height: 184.0,
                data: json!({
                    "kind": "markdown",
                    "title": doc.title,
                    "text": doc.text,
                }),
                embedded_node_ids: doc.embedded_node_ids,
                cited_node_ids: doc.cited_node_ids,
                citations: doc.citations,
            }
        }
        CreateNodeKind::Code | CreateNodeKind::Image => {
            let capture = match pre_prepared {
                Some(existing) => existing,
                None => {
                    let app = app.ok_or_else(|| {
                        AppError::internal(
                            "create-node (code/image) requires an active desktop AppHandle",
                        )
                    })?;
                    prepare_external_asset(app, parameters)
                        .await?
                        .ok_or_else(|| AppError::internal("Asset preparation returned empty"))?
                }
            };
            PreparedNode {
                kind: capture.kind,
                width: capture.width,
                height: capture.height,
                data: capture.data,
                embedded_node_ids: Vec::new(),
                cited_node_ids: Vec::new(),
                citations: Vec::new(),
            }
        }
    };

    if !clean_tags.is_empty() {
        prepared.data["tags"] = json!(clean_tags);
    }

    commit_node(
        tx,
        principal,
        run_id,
        space_id,
        section_id.as_deref(),
        prepared,
        now,
    )
    .await
}

async fn commit_node(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    run_id: Option<&str>,
    space_id: &str,
    section_id: Option<&str>,
    prepared: PreparedNode,
    now: i64,
) -> Result<Value, AppError> {
    let (mut snapshot, revision) = structure::repository::load_in_transaction(tx, space_id).await?;
    let placement_sources = combined_sources(&prepared.cited_node_ids, &prepared.embedded_node_ids);
    let geometry = plan_placement(
        tx,
        space_id,
        &snapshot,
        section_id,
        &prepared,
        &placement_sources,
    )
    .await?;
    let node_id = uuid::Uuid::new_v4().to_string();
    let mut node = InsertNode {
        id: node_id.clone(),
        kind: prepared.kind.into(),
        initial_x: geometry.x,
        initial_y: geometry.y,
        width: geometry.width,
        height: geometry.height,
        sizing_mode: geometry.sizing_mode,
        appearance: None,
        file_subpath: None,
        data: prepared.data,
        source_chunks: Vec::new(),
    };
    crate::spaces::knowledge::validation::normalize_node(tx, space_id, &node.kind, &mut node.data)
        .await?;
    let before = structure::history::capture(tx, space_id, &snapshot).await?;
    structure::creation::append_content(&mut snapshot, std::slice::from_ref(&node), section_id)?;
    if let Some(sec_id) = section_id {
        structure::expand_section_frame_to_children(&mut snapshot, sec_id)?;
    }
    nodes::insert_rows_with_actor(
        tx,
        space_id,
        std::slice::from_ref(&node),
        crate::spaces::knowledge::events::EventActor::new(
            principal.kind.event_actor_kind(),
            Some(&principal.id),
        ),
        now,
    )
    .await?;
    link_derives_from(
        tx,
        space_id,
        &node_id,
        &prepared.embedded_node_ids,
        &prepared.cited_node_ids,
        now,
    )
    .await?;
    if let (Some(run_id), true) = (
        run_id,
        prepared.kind == "markdown" && !prepared.cited_node_ids.is_empty(),
    ) {
        grounded_persistence::save_agent_document(
            tx,
            AgentGroundedDocument {
                space_id,
                output_node_id: &node_id,
                run_id,
                source_node_ids: &placement_sources,
                citations: &prepared.citations,
                now,
            },
        )
        .await?;
    }
    let edit_revision =
        structure::repository::save_in_transaction(tx, space_id, revision, None, &mut snapshot)
            .await?;
    let after = structure::history::capture(tx, space_id, &snapshot).await?;
    structure::history::record(tx, space_id, &before, &after).await?;
    nodes::touch_updated_at(tx, space_id, now).await?;
    let mut receipt = json!({
        "nodeId": node_id,
        "kind": node.kind,
        "knowledgeRevision": node.data["knowledgeRevision"],
        "editRevision": edit_revision,
        "principal": {"kind": principal.kind, "id": principal.id},
    });
    if let Some(sec_id) = section_id {
        receipt["sectionId"] = Value::String(sec_id.to_owned());
    }
    Ok(receipt)
}

async fn plan_placement(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    snapshot: &SpaceStructureSnapshot,
    section_id: Option<&str>,
    prepared: &PreparedNode,
    placement_sources: &[String],
) -> Result<NodeGeometry, AppError> {
    let requested = Size {
        width: prepared.width,
        height: prepared.height,
    };
    let fitted =
        structure::content_size::fitted_size(&prepared.data, &requested, SizingMode::Content)
            .unwrap_or(requested.clone());
    if let Some(sec_id) = section_id {
        let (x, y) = structure::place_in_section(
            snapshot,
            sec_id,
            fitted.width,
            fitted.height,
            &HashSet::new(),
        )?;
        return Ok(NodeGeometry {
            x,
            y,
            width: fitted.width,
            height: fitted.height,
            sizing_mode: SizingMode::Content,
        });
    }
    if placement_sources.is_empty() {
        let (x, y) = structure::place_new_content(
            &snapshot.structure,
            &snapshot.layouts,
            fitted.width,
            fitted.height,
        )?;
        return Ok(NodeGeometry {
            x,
            y,
            width: fitted.width,
            height: fitted.height,
            sizing_mode: SizingMode::Content,
        });
    }
    let cells = placement::plan(
        tx,
        space_id,
        &snapshot.structure,
        &snapshot.layouts,
        DerivedOutputs {
            sources: placement_sources,
            reserved: &[],
            members: vec![SetMember::new(
                &prepared.data,
                &requested,
                SizingMode::Content,
            )],
        },
    )
    .await?;
    let cell = &cells[0];
    Ok(NodeGeometry {
        x: cell.x,
        y: cell.y,
        width: cell.size.width,
        height: cell.size.height,
        sizing_mode: cell.sizing_mode,
    })
}
