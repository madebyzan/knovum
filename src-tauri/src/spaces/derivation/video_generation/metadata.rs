use serde::Serialize;
use sqlx::Row;
use tauri::AppHandle;

use super::super::metadata_sources::{self, DerivationSource};
use crate::ai::contracts::VideoInputMode;
use crate::spaces::db;

#[derive(Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct GeneratedVideoMetadata {
    execution_source: crate::ai::tasks::ExecutionSource,
    prompt: String,
    aspect_ratio: String,
    duration_seconds: i64,
    input_mode: VideoInputMode,
    created_at: i64,
    sources: Vec<DerivationSource>,
}

pub async fn get(app: &AppHandle, node_id: &str) -> Result<Option<GeneratedVideoMetadata>, String> {
    let pool = db::pool(app).await?;
    let row = sqlx::query("SELECT d.id,d.created_at,g.execution_source,g.prompt,g.aspect_ratio,g.duration_seconds,g.input_mode FROM spaces_knowledge_derivations d JOIN spaces_generated_videos g ON g.derivation_id=d.id WHERE d.output_node_id=$1 AND d.status='completed'")
        .bind(node_id).fetch_optional(pool).await.map_err(db::sql_error)?;
    let Some(row) = row else { return Ok(None) };
    let derivation_id: String = row.try_get("id").map_err(db::sql_error)?;
    Ok(Some(GeneratedVideoMetadata {
        execution_source: serde_json::from_str(
            &row.try_get::<String, _>("execution_source")
                .map_err(db::sql_error)?,
        )
        .map_err(db::json_error)?,
        prompt: row.try_get("prompt").map_err(db::sql_error)?,
        aspect_ratio: row.try_get("aspect_ratio").map_err(db::sql_error)?,
        duration_seconds: row.try_get("duration_seconds").map_err(db::sql_error)?,
        input_mode: serde_json::from_value(serde_json::Value::String(
            row.try_get("input_mode").map_err(db::sql_error)?,
        ))
        .map_err(db::json_error)?,
        created_at: row.try_get("created_at").map_err(db::sql_error)?,
        sources: metadata_sources::load(pool, &derivation_id).await?,
    }))
}
