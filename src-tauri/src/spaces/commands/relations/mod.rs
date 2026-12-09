use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};

use crate::foundation::app_error::AppError;
use crate::spaces::{
    db,
    knowledge::{contracts, events, invalidation},
};

pub(crate) mod batch;

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpaceRelationInput {
    pub(crate) id: String,
    pub(crate) space_id: String,
    pub(crate) source_id: String,
    pub(crate) target_id: String,
    pub(crate) kind: contracts::RelationKind,
    pub(crate) rationale: String,
    pub(crate) status: contracts::RelationStatus,
    pub(crate) confidence: Option<f64>,
}

async fn prepare_relation_write<R: Runtime>(
    app: &AppHandle<R>,
    relation: &SpaceRelationInput,
) -> Result<
    (
        sqlx::Transaction<'static, sqlx::Sqlite>,
        String,
        String,
        i64,
    ),
    String,
> {
    validate_relation(relation)?;
    let (source_id, target_id) = canonical_endpoints(relation);
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    crate::spaces::knowledge::relations::validate_endpoints(
        &mut tx,
        &relation.space_id,
        &source_id,
        &target_id,
    )
    .await?;
    Ok((tx, source_id, target_id, now))
}

#[tauri::command]
pub async fn create_relation<R: Runtime>(
    app: AppHandle<R>,
    relation: SpaceRelationInput,
) -> Result<(), AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(&app).await?;
    let mut tx = db::begin_write(pool).await?;
    create_relation_in_transaction(&mut tx, &relation, "human", None, now).await?;
    Ok((tx.commit().await.map_err(db::sql_error))?)
}

pub(crate) async fn create_relation_in_transaction(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    relation: &SpaceRelationInput,
    actor_kind: &str,
    actor_id: Option<&str>,
    now: i64,
) -> Result<(), String> {
    validate_relation(relation)?;
    let (source_id, target_id) = canonical_endpoints(relation);
    crate::spaces::knowledge::relations::validate_endpoints(
        tx,
        &relation.space_id,
        &source_id,
        &target_id,
    )
    .await?;
    if relation.kind == contracts::RelationKind::Reference {
        crate::spaces::knowledge::wikilinks::sync::clear_derived_for_pair(
            tx,
            &relation.space_id,
            &source_id,
            &target_id,
        )
        .await?;
    }
    sqlx::query(
        "INSERT INTO spaces_relations(\
           id, space_id, source_id, target_id, kind, rationale, status, confidence, actor_kind, actor_id, created_at, updated_at\
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)",
    )
    .bind(&relation.id).bind(&relation.space_id).bind(&source_id)
    .bind(&target_id).bind(relation.kind.as_str()).bind(&relation.rationale)
    .bind(relation.status.as_str()).bind(relation.confidence).bind(actor_kind)
    .bind(actor_id).bind(now).execute(&mut **tx).await.map_err(db::sql_error)?;
    append_relation_event(
        tx,
        relation,
        actor_kind,
        actor_id,
        "created",
        serde_json::json!({"kind": relation.kind}),
        now,
    )
    .await
}

#[tauri::command]
pub async fn update_relation<R: Runtime>(
    app: AppHandle<R>,
    relation: SpaceRelationInput,
) -> Result<(), AppError> {
    let (mut tx, source_id, target_id, now) = prepare_relation_write(&app, &relation).await?;
    apply_relation_update(&mut tx, &relation, &source_id, &target_id, now).await?;
    Ok((tx.commit().await.map_err(db::sql_error))?)
}

async fn apply_relation_update(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    relation: &SpaceRelationInput,
    source_id: &str,
    target_id: &str,
    now: i64,
) -> Result<(), String> {
    use sqlx::Row;
    crate::spaces::knowledge::wikilinks::sync::ensure_not_wikilink_relation(
        tx,
        &relation.space_id,
        &relation.id,
    )
    .await?;
    let prior = sqlx::query(
        "SELECT source_id, target_id, kind FROM spaces_relations \
         WHERE id=$1 AND space_id=$2 AND status <> 'invalidated'",
    )
    .bind(&relation.id)
    .bind(&relation.space_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?
    .ok_or_else(|| "Space Relation no longer exists".to_owned())?;
    let prior_source: String = prior.try_get("source_id").map_err(db::sql_error)?;
    let prior_target: String = prior.try_get("target_id").map_err(db::sql_error)?;
    let prior_kind: String = prior.try_get("kind").map_err(db::sql_error)?;
    if relation.kind == contracts::RelationKind::Reference {
        crate::spaces::knowledge::wikilinks::sync::clear_derived_for_pair(
            tx,
            &relation.space_id,
            source_id,
            target_id,
        )
        .await?;
    }
    let executed = sqlx::query(
        "UPDATE spaces_relations SET source_id=$1,target_id=$2,kind=$3,rationale=$4,status=$5,\
         confidence=$6,actor_kind=$7,actor_id=$8,updated_at=$9 WHERE id=$10 AND space_id=$11 AND status <> 'invalidated'",
    )
    .bind(source_id).bind(target_id).bind(relation.kind.as_str())
    .bind(&relation.rationale).bind(relation.status.as_str()).bind(relation.confidence)
    .bind("human").bind(Option::<&str>::None).bind(now)
    .bind(&relation.id).bind(&relation.space_id).execute(&mut **tx).await.map_err(db::sql_error)?;
    db::require_one(executed, "Space Relation no longer exists")?;
    if prior_kind == contracts::RelationKind::Reference.as_str()
        && (prior_source != source_id
            || prior_target != target_id
            || relation.kind != contracts::RelationKind::Reference)
    {
        crate::spaces::knowledge::wikilinks::sync::reconcile_derived_for_pair(
            tx,
            &relation.space_id,
            &prior_source,
            &prior_target,
            now,
        )
        .await?;
    }
    append_relation_event(
        tx,
        relation,
        "human",
        None,
        "updated",
        serde_json::json!({"kind": relation.kind, "status": relation.status}),
        now,
    )
    .await
}

#[tauri::command]
pub async fn revoke_relation<R: Runtime>(
    app: AppHandle<R>,
    relation_id: String,
) -> Result<(), AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(&app).await?;
    let mut tx = db::begin_write(pool).await?;
    if !invalidation::invalidate_relation(&mut tx, &relation_id, "human", None, now).await? {
        return Err(("Space Relation no longer exists".to_string()).into());
    }
    Ok((tx.commit().await.map_err(db::sql_error))?)
}

#[tauri::command]
pub async fn restore_relation<R: Runtime>(
    app: AppHandle<R>,
    relation_id: String,
) -> Result<(), AppError> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(&app).await?;
    let mut tx = db::begin_write(pool).await?;
    invalidation::restore_relation(&mut tx, &relation_id, "human", None, now).await?;
    Ok((tx.commit().await.map_err(db::sql_error))?)
}

pub(crate) fn validate_relation(relation: &SpaceRelationInput) -> Result<(), String> {
    crate::spaces::knowledge::relations::validate_current_status(relation.status.as_str())?;
    crate::spaces::knowledge::relations::validate_rationale(&relation.rationale)?;
    crate::spaces::knowledge::relations::validate_confidence(relation.confidence)
}

pub(crate) fn canonical_endpoints(relation: &SpaceRelationInput) -> (String, String) {
    crate::spaces::knowledge::relations::canonical_endpoints(
        relation.kind.as_str(),
        &relation.source_id,
        &relation.target_id,
    )
}

pub(crate) async fn append_relation_event(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    relation: &SpaceRelationInput,
    actor_kind: &str,
    actor_id: Option<&str>,
    event_kind: &str,
    payload: serde_json::Value,
    now: i64,
) -> Result<(), String> {
    events::append(
        tx,
        events::KnowledgeEvent::new(
            &relation.space_id,
            events::EventEntity::new("relation", &relation.id),
            event_kind,
            events::EventActor::new(actor_kind, actor_id),
            &payload,
            now,
        ),
    )
    .await
}
