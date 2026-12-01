mod markdown;
mod note;

use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};

use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::{CreateNodeKind, CreateNodeParameters},
        authorization::Principal,
        db,
        nodes::{self, contracts::InsertNode},
        structure::{self, SizingMode},
    },
};

const MAX_TITLE_UTF16: usize = 512;
const MAX_CONTENT_UTF16: usize = 4 * 1024 * 1024;
const MEDIA_LINEAGE: &str =
    "Embedded generated or existing Space media into this Markdown document";

pub(super) struct PreparedNode {
    pub(super) kind: &'static str,
    pub(super) width: f64,
    pub(super) height: f64,
    pub(super) data: Value,
    pub(super) embedded_node_ids: Vec<String>,
}

pub(crate) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
    now: i64,
) -> Result<Value, AppError> {
    let input: CreateNodeParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let title = validate_text(&input.title, "title", MAX_TITLE_UTF16)?;
    let content = validate_text(&input.content, "content", MAX_CONTENT_UTF16)?;
    let prepared = match input.kind {
        CreateNodeKind::Note => note::prepare(title, content),
        CreateNodeKind::Markdown => markdown::prepare(tx, space_id, title, content).await?,
    };
    commit_node(tx, principal, space_id, prepared, now).await
}

async fn commit_node(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    prepared: PreparedNode,
    now: i64,
) -> Result<Value, AppError> {
    let (mut snapshot, revision) = structure::repository::load_in_transaction(tx, space_id).await?;
    let (initial_x, initial_y) = structure::place_new_content(
        &snapshot.structure,
        &snapshot.layouts,
        prepared.width,
        prepared.height,
    )?;
    let node_id = uuid::Uuid::new_v4().to_string();
    let mut node = InsertNode {
        id: node_id.clone(),
        kind: prepared.kind.into(),
        initial_x,
        initial_y,
        width: prepared.width,
        height: prepared.height,
        sizing_mode: SizingMode::Content,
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
    for source_id in &prepared.embedded_node_ids {
        crate::spaces::derivation::relations::derives_from(
            tx,
            space_id,
            &node_id,
            source_id,
            MEDIA_LINEAGE,
            now,
        )
        .await?;
    }
    let edit_revision =
        structure::repository::save_in_transaction(tx, space_id, revision, &mut snapshot).await?;
    let after = structure::history::capture(tx, space_id, &snapshot).await?;
    structure::history::record(tx, space_id, &before, &after).await?;
    Ok(json!({
        "nodeId": node_id,
        "editRevision": edit_revision,
        "principal": {"kind": principal.kind, "id": principal.id},
    }))
}

fn validate_text<'a>(raw: &'a str, key: &str, max_utf16: usize) -> Result<&'a str, AppError> {
    let value = raw.trim();
    if value.is_empty() {
        return Err(AppError::invalid(format!("create-node requires {key}")));
    }
    if value.encode_utf16().count() > max_utf16 {
        return Err(AppError::invalid(format!(
            "create-node {key} exceeds its limit"
        )));
    }
    Ok(value)
}
