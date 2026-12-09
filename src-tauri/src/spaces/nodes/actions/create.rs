use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};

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
        nodes::{self, contracts::InsertNode},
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

pub(crate) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    run_id: Option<&str>,
    space_id: &str,
    parameters: &Value,
    now: i64,
) -> Result<Value, AppError> {
    let input: CreateNodeParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let title = validate_text("create-node", &input.title, "title", MAX_TITLE_UTF16)?;
    let content = validate_text("create-node", &input.content, "content", MAX_CONTENT_UTF16)?;
    let prepared = match input.kind {
        CreateNodeKind::Note => PreparedNode {
            kind: "note",
            width: 320.0,
            height: 220.0,
            data: note::payload(title, content),
            embedded_node_ids: Vec::new(),
            cited_node_ids: Vec::new(),
            citations: Vec::new(),
        },
        CreateNodeKind::Markdown => {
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
    };
    commit_node(tx, principal, run_id, space_id, prepared, now).await
}

async fn commit_node(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    run_id: Option<&str>,
    space_id: &str,
    prepared: PreparedNode,
    now: i64,
) -> Result<Value, AppError> {
    let (mut snapshot, revision) = structure::repository::load_in_transaction(tx, space_id).await?;
    let placement_sources = combined_sources(&prepared.cited_node_ids, &prepared.embedded_node_ids);
    let geometry = plan_placement(tx, space_id, &snapshot, &prepared, &placement_sources).await?;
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
    structure::creation::append_content(&mut snapshot, std::slice::from_ref(&node), None)?;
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
    Ok(json!({
        "nodeId": node_id,
        "knowledgeRevision": node.data["knowledgeRevision"],
        "editRevision": edit_revision,
        "principal": {"kind": principal.kind, "id": principal.id},
    }))
}

async fn plan_placement(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    snapshot: &SpaceStructureSnapshot,
    prepared: &PreparedNode,
    placement_sources: &[String],
) -> Result<NodeGeometry, AppError> {
    if placement_sources.is_empty() {
        let (x, y) = structure::place_new_content(
            &snapshot.structure,
            &snapshot.layouts,
            prepared.width,
            prepared.height,
        )?;
        return Ok(NodeGeometry {
            x,
            y,
            width: prepared.width,
            height: prepared.height,
            sizing_mode: SizingMode::Content,
        });
    }
    let requested = Size {
        width: prepared.width,
        height: prepared.height,
    };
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
