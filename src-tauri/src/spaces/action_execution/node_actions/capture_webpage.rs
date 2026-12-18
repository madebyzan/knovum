use std::collections::HashSet;

use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};
use uuid::Uuid;

use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::CaptureWebpageParameters,
        authorization::Principal,
        db,
        ingestion::{
            capture::find_duplicate_website_in_tx,
            payload::{prepare_webpage, sanitize_tags},
            url_normalize::normalize_url,
        },
        knowledge::events::EventActor,
        nodes::{self, InsertNode},
        structure::{self, SizingMode},
    },
};

pub(crate) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
    now: i64,
) -> Result<Value, AppError> {
    let input: CaptureWebpageParameters =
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

    if input.deduplicate {
        let normalized_url = normalize_url(&input.url)?;
        let dedup_url = match input
            .canonical_url
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            Some(canonical) => normalize_url(canonical)?,
            None => normalized_url,
        };
        if let Some(existing) = find_duplicate_website_in_tx(tx, space_id, &dedup_url).await? {
            return Ok(json!({
                "nodeId": existing.node_id,
                "spaceId": existing.space_id,
                "kind": existing.kind,
                "title": existing.title,
                "alreadyExists": true,
                "knowledgeRevision": existing.knowledge_revision,
                "principal": { "kind": principal.kind, "id": principal.id },
            }));
        }
    }

    let mut prepared = prepare_webpage(
        input.title.as_deref(),
        input.url,
        input.canonical_url,
        input.page_title,
        input.site_name,
        input.description,
        input.content_preview,
        input.sections,
    )?;
    if !clean_tags.is_empty() {
        prepared.data["tags"] = json!(clean_tags);
    }

    let (mut snapshot, revision) = structure::repository::load_in_transaction(tx, space_id).await?;
    let requested_size = structure::Size {
        width: prepared.width,
        height: prepared.height,
    };
    let fitted =
        structure::content_size::fitted_size(&prepared.data, &requested_size, SizingMode::Content)
            .unwrap_or(requested_size);
    let (x, y) = if let Some(sec_id) = section_id.as_deref() {
        structure::place_in_section(
            &snapshot,
            sec_id,
            fitted.width,
            fitted.height,
            &HashSet::new(),
        )?
    } else {
        structure::place_new_content(
            &snapshot.structure,
            &snapshot.layouts,
            fitted.width,
            fitted.height,
        )?
    };
    let node_id = Uuid::new_v4().to_string();
    let mut node = InsertNode {
        id: node_id.clone(),
        kind: prepared.kind.into(),
        initial_x: x,
        initial_y: y,
        width: fitted.width,
        height: fitted.height,
        sizing_mode: SizingMode::Content,
        appearance: None,
        file_subpath: None,
        data: prepared.data,
        source_chunks: Vec::new(),
    };
    crate::spaces::knowledge::validation::normalize_node(tx, space_id, &node.kind, &mut node.data)
        .await?;
    let before = structure::history::capture(tx, space_id, &snapshot).await?;
    structure::creation::append_content(
        &mut snapshot,
        std::slice::from_ref(&node),
        section_id.as_deref(),
    )?;
    if let Some(sec_id) = section_id.as_deref() {
        structure::expand_section_frame_to_children(&mut snapshot, sec_id)?;
    }
    nodes::insert_rows_with_actor(
        tx,
        space_id,
        std::slice::from_ref(&node),
        EventActor::new(principal.kind.event_actor_kind(), Some(&principal.id)),
        now,
    )
    .await?;
    let edit_revision =
        structure::repository::save_in_transaction(tx, space_id, revision, None, &mut snapshot)
            .await?;
    let after = structure::history::capture(tx, space_id, &snapshot).await?;
    structure::history::record(tx, space_id, &before, &after).await?;
    nodes::touch_updated_at(tx, space_id, now).await?;

    let mut receipt = json!({
        "nodeId": node_id,
        "spaceId": space_id,
        "kind": "website",
        "title": prepared.title,
        "alreadyExists": false,
        "editRevision": edit_revision,
        "knowledgeRevision": node.data["knowledgeRevision"],
        "principal": { "kind": principal.kind, "id": principal.id },
    });
    if let Some(sec_id) = section_id {
        receipt["sectionId"] = Value::String(sec_id);
    }
    Ok(receipt)
}
