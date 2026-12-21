mod completion;
pub(crate) mod contracts;
mod dependencies;
mod operations;
mod validation;

use std::collections::HashSet;

use tauri::{AppHandle, Runtime};

use crate::foundation::app_error::AppError;
use crate::spaces::{
    db,
    knowledge::{self, events::EventActor},
    structure::{self, StructureLayout},
};
use contracts::TransferSelectionRequest;
use contracts::TransferSelectionResponse;
use structure::editor_protection::{EditorResourceProtection, SpaceEditorResource};

pub(crate) struct TransferOptions<'a> {
    pub(crate) actor: EventActor<'a>,
    pub(crate) reposition_in_target: bool,
}

pub async fn transfer_selection<R: Runtime>(
    app: &AppHandle<R>,
    request: TransferSelectionRequest,
    editor_resources: &[SpaceEditorResource],
) -> Result<TransferSelectionResponse, AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    let transfer_receipt = transfer_selection_in_transaction(
        &mut tx,
        request,
        editor_resources,
        TransferOptions {
            actor: EventActor::new("human", None),
            reposition_in_target: false,
        },
        now,
    )
    .await?;
    tx.commit().await.map_err(db::sql_error)?;
    crate::spaces::knowledge::retrieval::invalidation_outbox::settle(
        &crate::spaces::knowledge::runtime(app),
        pool,
    )
    .await;
    Ok(transfer_receipt)
}

pub(crate) async fn transfer_selection_in_transaction(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    request: TransferSelectionRequest,
    editor_resources: &[SpaceEditorResource],
    options: TransferOptions<'_>,
    now: i64,
) -> Result<TransferSelectionResponse, AppError> {
    if request.source_space_id == request.target_space_id
        || request.root_structure_node_ids.is_empty()
    {
        return Err("Cross-Space move requires distinct Spaces and structure roots".into());
    }
    let digest = structure::receipts::digest(&request)?;
    if let Some(transfer_receipt) =
        structure::receipts::find_typed(tx, &request.mutation_id, &digest).await?
    {
        return Ok(transfer_receipt);
    }
    let protection = EditorResourceProtection::capture(tx, editor_resources).await?;
    validation::ensure_target_space(tx, &request.target_space_id).await?;
    let (mut source_snapshot, source_revision) =
        structure::repository::load_in_transaction(tx, &request.source_space_id).await?;
    let (mut target_snapshot, target_revision) =
        structure::repository::load_in_transaction(tx, &request.target_space_id).await?;
    if source_revision != request.expected_source_edit_revision
        || target_revision != request.expected_target_edit_revision
    {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::SpaceEditRevisionConflict,
            "Cross-Space edit revision conflict",
        ));
    }
    let mut source_before =
        structure::history::capture(tx, &request.source_space_id, &source_snapshot).await?;
    let target_before =
        structure::history::capture(tx, &request.target_space_id, &target_snapshot).await?;
    let structure_plan = structure::transfer::plan(
        &mut source_snapshot,
        &mut target_snapshot,
        &request.root_structure_node_ids,
        request.target_parent_id.as_deref(),
        request.target_order,
    )?;
    let selected = &structure_plan.moved_node_ids;
    let selected_set: HashSet<&str> = selected.iter().map(String::as_str).collect();
    let selected_structure_nodes: HashSet<&str> = structure_plan
        .moved_structure_node_ids
        .iter()
        .map(String::as_str)
        .collect();

    validation::validate_nodes(tx, &request.source_space_id, &selected_set).await?;
    let carried = dependencies::carried(
        tx,
        &request.source_space_id,
        &selected_set,
        request.dependency_policy,
    )
    .await?;
    dependencies::sever(tx, &carried, &mut source_snapshot).await?;
    source_before.omit_relations(&carried.relations.severed);
    knowledge::grounding::references::detach_nodes(tx, &request.source_space_id, selected).await?;
    operations::update_portals(tx, &request, &selected_set, &selected_structure_nodes, now).await?;

    structure::repository::rows::erase(
        tx,
        &request.source_space_id,
        &structure_plan.source_structure_node_ids_deepest_first,
    )
    .await?;

    // Move nodes first. Database triggers enforce same-Space endpoints on dependent rows,
    // so dependents must only change Space after their referenced nodes have moved.
    operations::remove_scene_focus(tx, &request.source_space_id, &selected_structure_nodes, now)
        .await?;
    for id in selected {
        sqlx::query(
            "UPDATE spaces_nodes SET space_id=$1,updated_at=$2 WHERE id=$3 AND space_id=$4",
        )
        .bind(&request.target_space_id)
        .bind(now)
        .bind(id)
        .bind(&request.source_space_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    }

    crate::spaces::knowledge::derivation_ownership::follow_moved_nodes(tx, selected, now).await?;
    operations::move_dependencies(tx, &request, &carried, now).await?;
    knowledge::wikilinks::sync::transfer_to_space(
        tx,
        &request.source_space_id,
        &request.target_space_id,
        selected,
        now,
    )
    .await?;
    structure::transfer::move_relation_styles(
        &mut source_snapshot,
        &mut target_snapshot,
        &carried.relations.moved,
    );
    sqlx::query(
        "DELETE FROM spaces_chunk_embeddings WHERE chunk_id IN ( \
         SELECT id FROM spaces_knowledge_chunks WHERE node_id IN (SELECT value FROM json_each($1)) \
        )",
    )
    .bind(sqlx::types::Json(selected))
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    sqlx::query("UPDATE spaces_knowledge_chunks SET space_id=$1,updated_at=$2 WHERE space_id=$3 AND node_id IN (SELECT value FROM json_each($4))")
        .bind(&request.target_space_id).bind(now).bind(&request.source_space_id).bind(sqlx::types::Json(selected))
        .execute(&mut **tx).await.map_err(db::sql_error)?;
    sqlx::query(
        "UPDATE spaces_node_annotations \
         SET space_id=$1, \
             promoted_node_id=CASE WHEN promoted_node_id IN (SELECT value FROM json_each($4)) THEN promoted_node_id ELSE NULL END, \
             updated_at=$2 \
         WHERE space_id=$3 AND node_id IN (SELECT value FROM json_each($4))",
    )
    .bind(&request.target_space_id)
    .bind(now)
    .bind(&request.source_space_id)
    .bind(sqlx::types::Json(selected))
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    sqlx::query(
        "UPDATE spaces_node_annotations SET promoted_node_id=NULL,updated_at=$1 \
         WHERE space_id=$2 AND promoted_node_id IN (SELECT value FROM json_each($3))",
    )
    .bind(now)
    .bind(&request.source_space_id)
    .bind(sqlx::types::Json(selected))
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    if options.reposition_in_target {
        reposition_transferred_roots(
            &mut target_snapshot,
            request.target_parent_id.as_deref(),
            &request.root_structure_node_ids,
        )?;
    }
    let transfer_receipt = completion::complete(
        tx,
        completion::TransferCompletion {
            request: &request,
            digest: &digest,
            structure_plan,
            source_snapshot: &mut source_snapshot,
            target_snapshot: &mut target_snapshot,
            source_before: &source_before,
            target_before: &target_before,
            source_revision,
            target_revision,
            moved_relation_ids: &carried.relations.moved,
            moved_provenance_ids: &carried.provenance.moved,
            actor: options.actor,
            now,
        },
    )
    .await?;
    protection.ensure_preserved(tx).await?;
    Ok(transfer_receipt)
}

fn reposition_transferred_roots(
    snapshot: &mut structure::repository::SpaceStructureSnapshot,
    target_section_id: Option<&str>,
    moved_structure_ids: &[String],
) -> Result<(), AppError> {
    let mut unplaced: HashSet<&str> = moved_structure_ids.iter().map(String::as_str).collect();
    for sid in moved_structure_ids {
        let (width, height) = snapshot
            .layouts
            .iter()
            .find_map(|layout| match layout {
                StructureLayout::Content {
                    structure_node_id,
                    size,
                    ..
                } if structure_node_id == sid => Some((size.width, size.height)),
                _ => None,
            })
            .unwrap_or((320.0, 220.0));
        let (wx, wy) = if let Some(sec_id) = target_section_id {
            structure::place_in_section(snapshot, sec_id, width, height, &unplaced)?
        } else {
            structure::place_new_content_excluding(
                &snapshot.structure,
                &snapshot.layouts,
                width,
                height,
                &unplaced,
            )?
        };
        let (local_x, local_y) = if let Some(sec_id) = target_section_id {
            let sec_pos = snapshot
                .layouts
                .iter()
                .find_map(|layout| match layout {
                    StructureLayout::Section {
                        structure_node_id,
                        position,
                        ..
                    } if structure_node_id == sec_id => Some(position.clone()),
                    _ => None,
                })
                .unwrap_or(structure::Point { x: 0.0, y: 0.0 });
            (wx - sec_pos.x, wy - sec_pos.y)
        } else {
            (wx, wy)
        };
        for layout in &mut snapshot.layouts {
            if layout.structure_node_id() == sid {
                if let StructureLayout::Content { transform, .. } = layout {
                    transform.x = local_x;
                    transform.y = local_y;
                    transform.rotation = 0.0;
                    transform.scale = 1.0;
                }
                break;
            }
        }
        unplaced.remove(sid.as_str());
    }
    if let Some(sec_id) = target_section_id {
        structure::expand_section_frame_to_children(snapshot, sec_id)?;
    }
    Ok(())
}
