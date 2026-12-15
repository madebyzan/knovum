use crate::foundation::app_error::AppError;
use serde::Serialize;
use sqlx::{Sqlite, Transaction};
use tauri::{AppHandle, Runtime};
use ts_rs::TS;

use super::{nodes, relations, scenes};
use crate::spaces::{canvas_view_state, db, structure};

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub(crate) struct SpaceSessionProjection {
    nodes: Vec<nodes::SpaceNodeProjection>,
    scenes: Vec<scenes::SpaceSceneProjection>,
    relations: Vec<relations::SpaceRelationProjection>,
    edit_snapshot: structure::SpaceEditSnapshotResponse,
    canvas_view_state: Option<canvas_view_state::CanvasViewState>,
    session_revision: String,
}

#[derive(Serialize, TS)]
#[serde(tag = "status", rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub(crate) enum SpaceSessionProjectionOutcome {
    Unchanged {
        #[serde(rename = "sessionRevision")]
        session_revision: String,
    },
    Loaded {
        projection: SpaceSessionProjection,
    },
}

pub(crate) async fn compute_session_revision(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
) -> Result<String, String> {
    let edit_revision: i64 = sqlx::query_scalar(
        "SELECT COALESCE((SELECT revision FROM spaces_edit_state WHERE space_id = $1), 0)",
    )
    .bind(space_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let (node_count, node_max, node_sum): (i64, i64, i64) = sqlx::query_as(
        "SELECT COUNT(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(updated_at), 0) \
         FROM spaces_nodes WHERE space_id = $1 AND deleted_at IS NULL",
    )
    .bind(space_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let (scene_count, scene_max, scene_sum): (i64, i64, i64) = sqlx::query_as(
        "SELECT COUNT(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(updated_at), 0) \
         FROM spaces_scenes WHERE space_id = $1",
    )
    .bind(space_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let (rel_count, rel_max, rel_sum): (i64, i64, i64) = sqlx::query_as(
        "SELECT COUNT(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(updated_at), 0) \
         FROM spaces_relations WHERE space_id = $1 AND status <> 'invalidated'",
    )
    .bind(space_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(format!(
        "v1:{edit_revision}:{node_count}:{node_max}:{node_sum}:{scene_count}:{scene_max}:{scene_sum}:{rel_count}:{rel_max}:{rel_sum}"
    ))
}

pub(crate) async fn load_session_projection_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    known_revision: Option<&str>,
) -> Result<SpaceSessionProjectionOutcome, String> {
    let session_revision = compute_session_revision(tx, space_id).await?;
    if known_revision == Some(session_revision.as_str()) {
        return Ok(SpaceSessionProjectionOutcome::Unchanged { session_revision });
    }
    let (snapshot, edit_revision) =
        structure::repository::load_in_transaction(tx, space_id).await?;
    let nodes = nodes::list_in_transaction(tx, space_id).await?;
    let scenes = scenes::list_in_transaction(tx, space_id).await?;
    let relations = relations::list_in_transaction(tx, space_id).await?;
    let canvas_view_state = canvas_view_state::load_in_transaction(tx, space_id).await?;
    Ok(SpaceSessionProjectionOutcome::Loaded {
        projection: SpaceSessionProjection {
            nodes,
            scenes,
            relations,
            edit_snapshot: structure::SpaceEditSnapshotResponse {
                edit_revision,
                structure: snapshot.structure,
                layouts: snapshot.layouts,
                relation_styles: snapshot.relation_styles,
            },
            canvas_view_state,
            session_revision,
        },
    })
}

#[tauri::command]
pub(crate) async fn load_space_session_projection<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
    known_revision: Option<String>,
) -> Result<SpaceSessionProjectionOutcome, AppError> {
    let pool = db::pool(&app).await?;
    let mut tx = pool.begin().await.map_err(db::sql_error)?;
    let outcome =
        load_session_projection_in_transaction(&mut tx, &space_id, known_revision.as_deref())
            .await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(outcome)
}
