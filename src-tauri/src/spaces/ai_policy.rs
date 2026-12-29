use std::collections::BTreeMap;

use knovum_ai::contracts::{RoutingPurpose, TaskTarget};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::{foundation::app_error::AppError, spaces::db};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SpaceAiPolicy {
    pub space_id: String,
    #[serde(default)]
    pub purpose_targets: BTreeMap<RoutingPurpose, TaskTarget>,
}

pub(crate) async fn load(pool: &SqlitePool, space_id: &str) -> Result<SpaceAiPolicy, AppError> {
    let row: Option<String> = sqlx::query_scalar(
        "SELECT purpose_targets_json FROM spaces_ai_policies WHERE space_id = ?1",
    )
    .bind(space_id)
    .fetch_optional(pool)
    .await
    .map_err(|error| AppError::internal(db::sql_error(error)))?;

    let Some(targets_raw) = row else {
        return Ok(SpaceAiPolicy {
            space_id: space_id.to_owned(),
            purpose_targets: BTreeMap::new(),
        });
    };
    let purpose_targets: BTreeMap<RoutingPurpose, TaskTarget> = serde_json::from_str(&targets_raw)
        .map_err(|error| AppError::internal(db::json_error(error)))?;

    Ok(SpaceAiPolicy {
        space_id: space_id.to_owned(),
        purpose_targets,
    })
}

pub(crate) async fn save(
    pool: &SqlitePool,
    policy: SpaceAiPolicy,
) -> Result<SpaceAiPolicy, AppError> {
    if policy.space_id.trim().is_empty() {
        return Err(AppError::invalid("Space ID must not be empty"));
    }
    let now = chrono::Utc::now().timestamp_millis();
    let targets_json = serde_json::to_string(&policy.purpose_targets)
        .map_err(|error| AppError::invalid(error.to_string()))?;

    let mut tx = db::begin_write(pool).await.map_err(AppError::internal)?;
    sqlx::query(
        "INSERT INTO spaces_ai_policies (space_id, purpose_targets_json, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(space_id) DO UPDATE SET
           purpose_targets_json = excluded.purpose_targets_json,
           updated_at = excluded.updated_at",
    )
    .bind(&policy.space_id)
    .bind(targets_json)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(|error| AppError::internal(db::sql_error(error)))?;
    tx.commit()
        .await
        .map_err(|error| AppError::internal(db::sql_error(error)))?;

    Ok(policy)
}
