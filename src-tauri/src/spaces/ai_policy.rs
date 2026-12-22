use std::collections::BTreeMap;

use knovum_ai::contracts::{
    ExecutionCapability, ModelExecutionTarget, ModelTargetSelection, PrivacyTier, RoutingPurpose,
    TaskExecutionTarget, TaskTarget, TaskTargetSelection,
};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use tauri::{AppHandle, Runtime};

use crate::{foundation::app_error::AppError, spaces::db};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SpaceAiPolicy {
    pub space_id: String,
    #[serde(default)]
    pub privacy_tier: PrivacyTier,
    #[serde(default)]
    pub purpose_targets: BTreeMap<RoutingPurpose, TaskTarget>,
}

pub(crate) async fn load(pool: &SqlitePool, space_id: &str) -> Result<SpaceAiPolicy, AppError> {
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT privacy_tier, purpose_targets_json FROM spaces_ai_policies WHERE space_id = ?1",
    )
    .bind(space_id)
    .fetch_optional(pool)
    .await
    .map_err(|error| AppError::internal(db::sql_error(error)))?;

    let Some((tier_raw, targets_raw)) = row else {
        return Ok(SpaceAiPolicy {
            space_id: space_id.to_owned(),
            privacy_tier: PrivacyTier::Standard,
            purpose_targets: BTreeMap::new(),
        });
    };
    let privacy_tier = parse_privacy_tier(&tier_raw)?;
    let purpose_targets: BTreeMap<RoutingPurpose, TaskTarget> = serde_json::from_str(&targets_raw)
        .map_err(|error| AppError::internal(db::json_error(error)))?;

    Ok(SpaceAiPolicy {
        space_id: space_id.to_owned(),
        privacy_tier,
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
    let tier_str = serialize_privacy_tier(policy.privacy_tier);
    let targets_json = serde_json::to_string(&policy.purpose_targets)
        .map_err(|error| AppError::invalid(error.to_string()))?;

    let mut tx = db::begin_write(pool).await.map_err(AppError::internal)?;
    sqlx::query(
        "INSERT INTO spaces_ai_policies (space_id, privacy_tier, purpose_targets_json, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(space_id) DO UPDATE SET
           privacy_tier = excluded.privacy_tier,
           purpose_targets_json = excluded.purpose_targets_json,
           updated_at = excluded.updated_at",
    )
    .bind(&policy.space_id)
    .bind(tier_str)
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

pub(crate) async fn privacy_tier(
    pool: &SqlitePool,
    space_id: &str,
) -> Result<PrivacyTier, AppError> {
    Ok(load(pool, space_id).await?.privacy_tier)
}

pub(crate) async fn resolve_task<R: Runtime>(
    app: &AppHandle<R>,
    pool: &SqlitePool,
    space_id: &str,
    selection: TaskTargetSelection,
    capability: ExecutionCapability,
) -> Result<TaskExecutionTarget, AppError> {
    let tier = privacy_tier(pool, space_id).await?;
    knovum_ai::settings::resolve_task_with_privacy(
        &crate::ai::runtime(app),
        selection,
        capability,
        tier,
    )
}

pub(crate) async fn resolve_candidates<R: Runtime>(
    app: &AppHandle<R>,
    pool: &SqlitePool,
    space_id: &str,
    selection: TaskTargetSelection,
    capability: ExecutionCapability,
) -> Result<Vec<TaskExecutionTarget>, AppError> {
    let tier = privacy_tier(pool, space_id).await?;
    knovum_ai::settings::resolve_task_candidates(
        &crate::ai::runtime(app),
        selection,
        capability,
        tier,
    )
}

pub(crate) async fn resolve_builtin_agent<R: Runtime>(
    app: &AppHandle<R>,
    pool: &SqlitePool,
    space_id: &str,
    selection: ModelTargetSelection,
    capability: ExecutionCapability,
) -> Result<ModelExecutionTarget, AppError> {
    let tier = privacy_tier(pool, space_id).await?;
    knovum_ai::settings::resolve_builtin_agent_with_privacy(
        &crate::ai::runtime(app),
        selection,
        capability,
        tier,
    )
}

pub(crate) async fn ensure_external_agent_allowed(
    pool: &SqlitePool,
    space_id: &str,
) -> Result<(), AppError> {
    if privacy_tier(pool, space_id).await? == PrivacyTier::LocalOnly {
        return Err(AppError::invalid(
            "Local-only privacy tier forbids cloud-backed Desktop Agents",
        ));
    }
    Ok(())
}

fn serialize_privacy_tier(tier: PrivacyTier) -> &'static str {
    match tier {
        PrivacyTier::Standard => "standard",
        PrivacyTier::LocalOnly => "local_only",
    }
}

fn parse_privacy_tier(raw: &str) -> Result<PrivacyTier, AppError> {
    match raw {
        "standard" => Ok(PrivacyTier::Standard),
        "local_only" => Ok(PrivacyTier::LocalOnly),
        other => Err(AppError::internal(format!(
            "Invalid stored privacy_tier '{other}'"
        ))),
    }
}
