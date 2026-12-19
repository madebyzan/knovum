use serde::{Deserialize, Serialize};
use sqlx::{Row, Sqlite, Transaction};
use ts_rs::TS;
use uuid::Uuid;

use crate::spaces::{
    db,
    knowledge::{
        contracts::{self, KnowledgeActorKind, RelationKind, RelationOrigin, RelationStatus},
        events, relations, wikilinks,
    },
};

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

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpaceRelationProjection {
    pub id: String,
    pub space_id: String,
    pub source_id: String,
    pub target_id: String,
    pub kind: RelationKind,
    pub origin: RelationOrigin,
    pub rationale: String,
    pub status: RelationStatus,
    pub status_before_invalidation: Option<RelationStatus>,
    pub confidence: Option<f64>,
    pub actor_kind: KnowledgeActorKind,
    pub actor_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

pub(crate) fn validate_relation(relation: &SpaceRelationInput) -> Result<(), String> {
    relations::validate_current_status(relation.status.as_str())?;
    relations::validate_rationale(&relation.rationale)?;
    relations::validate_confidence(relation.confidence)
}

pub(crate) fn canonical_endpoints(relation: &SpaceRelationInput) -> (String, String) {
    relations::canonical_endpoints(
        relation.kind.as_str(),
        &relation.source_id,
        &relation.target_id,
    )
}

pub(crate) async fn append_relation_event(
    tx: &mut Transaction<'_, Sqlite>,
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

pub(crate) async fn create_relation_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    relation: &SpaceRelationInput,
    actor_kind: &str,
    actor_id: Option<&str>,
    now: i64,
) -> Result<(), String> {
    validate_relation(relation)?;
    let (source_id, target_id) = canonical_endpoints(relation);
    relations::validate_endpoints(tx, &relation.space_id, &source_id, &target_id).await?;
    if relation.kind == contracts::RelationKind::Reference {
        wikilinks::sync::clear_derived_for_pair(tx, &relation.space_id, &source_id, &target_id)
            .await?;
    }
    sqlx::query(
        "INSERT INTO spaces_relations(\
           id, space_id, source_id, target_id, kind, rationale, status, confidence, actor_kind, actor_id, created_at, updated_at\
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)",
    )
    .bind(&relation.id)
    .bind(&relation.space_id)
    .bind(&source_id)
    .bind(&target_id)
    .bind(relation.kind.as_str())
    .bind(&relation.rationale)
    .bind(relation.status.as_str())
    .bind(relation.confidence)
    .bind(actor_kind)
    .bind(actor_id)
    .bind(now)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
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

pub(crate) async fn derives_from(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    output_id: &str,
    source_id: &str,
    lineage: &'static str,
    now: i64,
) -> Result<(), String> {
    let relation = SpaceRelationInput {
        id: Uuid::new_v4().to_string(),
        space_id: space_id.into(),
        source_id: output_id.into(),
        target_id: source_id.into(),
        kind: RelationKind::DerivesFrom,
        rationale: lineage.to_owned(),
        status: RelationStatus::Active,
        confidence: None,
    };
    create_relation_in_transaction(
        tx,
        &relation,
        KnowledgeActorKind::System.as_str(),
        None,
        now,
    )
    .await
}

pub(crate) async fn list_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
) -> Result<Vec<SpaceRelationProjection>, String> {
    let rows = sqlx::query(
        "SELECT id, space_id, source_id, target_id, kind, origin, rationale, status, status_before_invalidation, confidence, \
         actor_kind, actor_id, created_at, updated_at FROM spaces_relations \
         WHERE space_id = ? AND status <> 'invalidated' ORDER BY created_at",
    )
    .bind(space_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    rows.into_iter().map(decode_relation_projection).collect()
}

fn decode_relation_projection(
    row: sqlx::sqlite::SqliteRow,
) -> Result<SpaceRelationProjection, String> {
    Ok(SpaceRelationProjection {
        id: row.try_get::<String, _>("id").map_err(db::sql_error)?,
        space_id: row
            .try_get::<String, _>("space_id")
            .map_err(db::sql_error)?,
        source_id: row
            .try_get::<String, _>("source_id")
            .map_err(db::sql_error)?,
        target_id: row
            .try_get::<String, _>("target_id")
            .map_err(db::sql_error)?,
        kind: RelationKind::parse(&row.try_get::<String, _>("kind").map_err(db::sql_error)?)?,
        origin: RelationOrigin::parse(&row.try_get::<String, _>("origin").map_err(db::sql_error)?)?,
        rationale: row
            .try_get::<String, _>("rationale")
            .map_err(db::sql_error)?,
        status: RelationStatus::parse(&row.try_get::<String, _>("status").map_err(db::sql_error)?)?,
        status_before_invalidation: row
            .try_get::<Option<String>, _>("status_before_invalidation")
            .map_err(db::sql_error)?
            .as_deref()
            .map(RelationStatus::parse)
            .transpose()?,
        confidence: row
            .try_get::<Option<f64>, _>("confidence")
            .map_err(db::sql_error)?,
        actor_kind: KnowledgeActorKind::parse(
            &row.try_get::<String, _>("actor_kind")
                .map_err(db::sql_error)?,
        )?,
        actor_id: row
            .try_get::<Option<String>, _>("actor_id")
            .map_err(db::sql_error)?,
        created_at: row.try_get::<i64, _>("created_at").map_err(db::sql_error)?,
        updated_at: row.try_get::<i64, _>("updated_at").map_err(db::sql_error)?,
    })
}
