use crate::foundation::app_error::AppError;
use tauri::{AppHandle, Runtime};

use super::contracts::{CommittedNodeContent, CreatedNodes, InsertNodesRequest};
use crate::spaces::{
    db,
    nodes::{insert_rows_in_transaction, touch_updated_at},
    structure,
};

pub async fn insert_many<R: Runtime>(
    app: &AppHandle<R>,
    request: InsertNodesRequest,
) -> Result<CreatedNodes, AppError> {
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    let created = insert_many_in_transaction(&mut tx, request).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(created)
}

pub(in crate::spaces) async fn insert_many_in_transaction(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    mut request: InsertNodesRequest,
) -> Result<CreatedNodes, AppError> {
    if request.nodes.is_empty() {
        return Err("Node creation requires at least one node".into());
    }
    if request.mutation_id.is_empty() || request.mutation_id.encode_utf16().count() > 128 {
        return Err("Mutation ID must contain 1 to 128 characters".into());
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    let digest = structure::receipts::digest(&request)?;
    if let Some(created) =
        structure::receipts::find_typed(tx, &request.mutation_id, &digest).await?
    {
        return Ok(created);
    }
    let (mut snapshot, revision) =
        structure::repository::load_in_transaction(tx, &request.space_id).await?;
    for node in &mut request.nodes {
        crate::spaces::knowledge::validation::normalize_node(
            tx,
            &request.space_id,
            &node.kind,
            &mut node.data,
        )
        .await?;
    }
    let before = structure::history::capture(tx, &request.space_id, &snapshot).await?;
    let selection = structure::creation::append_content(
        &mut snapshot,
        &request.nodes,
        request.target_parent_id.as_deref(),
    )?;
    insert_rows_in_transaction(tx, &request.space_id, &request.nodes, now).await?;
    let edit_revision = structure::repository::save_in_transaction(
        tx,
        &request.space_id,
        revision,
        None,
        &mut snapshot,
    )
    .await?;
    structure::portal_integrity::validate_structure_targets(tx, &[&request.space_id]).await?;
    let after = structure::history::capture(tx, &request.space_id, &snapshot).await?;
    structure::history::record(tx, &request.space_id, &before, &after).await?;
    let has_wikilink_sources = request.nodes.iter().any(|node| {
        crate::spaces::knowledge::wikilinks::extract::is_wikilink_source_kind(&node.kind)
    });
    let relations = if has_wikilink_sources {
        Some(
            crate::spaces::knowledge::relations::store::list_in_transaction(tx, &request.space_id)
                .await?,
        )
    } else {
        None
    };
    let created = CreatedNodes {
        edit_revision,
        nodes: request
            .nodes
            .into_iter()
            .map(|node| CommittedNodeContent {
                id: node.id,
                data: node.data,
            })
            .collect(),
        relations,
    };
    structure::receipts::insert_typed(
        tx,
        &request.mutation_id,
        &request.space_id,
        &digest,
        edit_revision,
        &selection,
        &created,
    )
    .await?;
    touch_updated_at(tx, &request.space_id, now).await?;
    Ok(created)
}
