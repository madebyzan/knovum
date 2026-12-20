use std::path::PathBuf;

use serde_json::Value;
use sqlx::Row;

use super::persistence;
use crate::foundation::app_error::AppError;
use crate::spaces::{
    assets::{
        asset_directory, audio, import::media::cleanup_stale_workspaces, transfer::remove_path,
    },
    db,
};

const INTERRUPTED_ASSETS: &str =
    "SELECT n.id, n.space_id, n.data FROM spaces_nodes n \
     WHERE n.deleted_at IS NULL \
       AND json_extract(n.data, '$.processingState') IN ('importing','processing') \
       AND NOT EXISTS ( \
         SELECT 1 FROM spaces_runs r \
         WHERE r.scope_kind='space' AND n.id = r.id || '-output' AND n.space_id = r.home_space_id \
           AND r.state IN ('queued','running','waiting','paused') \
           AND NOT EXISTS (SELECT 1 FROM spaces_knowledge_derivations d WHERE d.output_node_id=n.id) \
           AND NOT EXISTS (SELECT 1 FROM spaces_run_attempts a WHERE a.run_id=r.id AND a.state IN ('claimed','executing','waiting_external')) \
       )";

pub(crate) async fn reconcile_interrupted_work(app: &tauri::AppHandle) -> Result<(), String> {
    reconcile(app).await.map_err(|error| error.to_string())
}

pub async fn reconcile(app: &tauri::AppHandle) -> Result<(), AppError> {
    let pool = db::pool(app).await?;
    let rows = sqlx::query(INTERRUPTED_ASSETS)
        .fetch_all(pool)
        .await
        .map_err(db::sql_error)?;

    for row in rows {
        let node_id: String = row.try_get("id").map_err(db::sql_error)?;
        let space_id: String = row.try_get("space_id").map_err(db::sql_error)?;
        let raw: String = row.try_get("data").map_err(db::sql_error)?;
        let mut data: Value = serde_json::from_str(&raw).map_err(db::json_error)?;
        match data.get("processingState").and_then(Value::as_str) {
            Some("importing") => {
                recover_interrupted_import(app, &space_id, &node_id, &mut data).await?
            }
            Some("processing") => {
                recover_interrupted_processing(app, &space_id, &node_id, &mut data).await?
            }
            _ => return Err("Interrupted asset query returned an invalid processing state".into()),
        }
    }
    audio::cleanup_stale(app)?;
    knovum_media::media::workspace::cleanup_stale(&crate::foundation::tauri_paths::TauriAppPaths(
        app,
    ))?;
    cleanup_stale_workspaces(app)?;
    Ok(())
}

async fn recover_interrupted_import(
    app: &tauri::AppHandle,
    space_id: &str,
    node_id: &str,
    payload: &mut Value,
) -> Result<(), AppError> {
    if let Some(path) = payload.get("assetPath").and_then(Value::as_str) {
        remove_owned_partial(app, PathBuf::from(path))?;
    }
    persistence::persist_processing_state(app, space_id, node_id, payload, "failed", None, None)
        .await
}

async fn recover_interrupted_processing(
    app: &tauri::AppHandle,
    space_id: &str,
    node_id: &str,
    data: &mut Value,
) -> Result<(), AppError> {
    persistence::persist_processing_state(app, space_id, node_id, data, "failed", None, None).await
}

fn remove_owned_partial(app: &tauri::AppHandle, path: PathBuf) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    let root = asset_directory(app)?;
    if path.parent() != Some(root.as_path()) {
        return Err("Interrupted import path is outside the Space asset directory".to_owned());
    }
    remove_path(&path)
}

#[cfg(test)]
#[path = "tests/recovery.rs"]
mod tests;
