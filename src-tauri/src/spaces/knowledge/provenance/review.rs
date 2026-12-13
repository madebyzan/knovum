use serde_json::{json, Value};
use sqlx::{Row, Sqlite, Transaction};
use uuid::Uuid;

use super::validation;
use crate::{
    documents::locator,
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::{ProvenanceReviewDecision, ReviewProvenanceParameters},
        authorization::Principal,
        db,
        knowledge::events,
    },
};

pub(crate) async fn review_in_transaction(
    tx: &mut Transaction<'_, Sqlite>,
    principal: &Principal,
    space_id: &str,
    parameters: &Value,
    now: i64,
) -> Result<Value, AppError> {
    let input: ReviewProvenanceParameters =
        serde_json::from_value(parameters.clone()).map_err(db::json_error)?;
    let provenance_id = input.provenance_id.trim();
    if provenance_id.is_empty() {
        return Err(AppError::invalid("review-provenance requires provenanceId"));
    }
    let row = sqlx::query(
        "SELECT id, target_kind, target_id, source_node_id, locator, quote, status \
         FROM spaces_provenance WHERE id=$1 AND space_id=$2",
    )
    .bind(provenance_id)
    .bind(space_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?
    .ok_or_else(|| {
        AppError::invalid(format!(
            "provenance-unavailable: provenance {provenance_id} was not found in this Space"
        ))
    })?;
    let status: String = row.try_get("status").map_err(db::sql_error)?;
    if status != "active" {
        return Err(AppError::invalid(format!(
            "provenance-not-active: provenance {provenance_id} is already '{status}'"
        )));
    }
    let actor = events::EventActor::new(principal.kind.event_actor_kind(), Some(&principal.id));
    let reason = input
        .reason
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());

    match input.decision {
        ProvenanceReviewDecision::Invalidate => {
            sqlx::query(
                "UPDATE spaces_provenance SET status='invalidated', updated_at=$1 WHERE id=$2",
            )
            .bind(now)
            .bind(provenance_id)
            .execute(&mut **tx)
            .await
            .map_err(db::sql_error)?;
            let mut payload = json!({});
            if let Some(reason) = reason {
                payload["reason"] = Value::String(reason.to_owned());
            }
            events::append(
                tx,
                events::KnowledgeEvent::new(
                    space_id,
                    events::EventEntity::new("provenance", provenance_id),
                    "invalidated",
                    actor,
                    &payload,
                    now,
                ),
            )
            .await?;
            Ok(json!({
                "provenanceId": provenance_id,
                "decision": "invalidate",
                "status": "invalidated",
                "principal": { "kind": principal.kind, "id": principal.id },
            }))
        }
        ProvenanceReviewDecision::Reverify => {
            let target_kind: String = row.try_get("target_kind").map_err(db::sql_error)?;
            let target_id: String = row.try_get("target_id").map_err(db::sql_error)?;
            let source_node_id: String = row.try_get("source_node_id").map_err(db::sql_error)?;
            let raw_locator: String = row.try_get("locator").map_err(db::sql_error)?;
            let existing_quote: String = row.try_get("quote").map_err(db::sql_error)?;

            validation::ensure_target_entity(tx, space_id, &target_kind, &target_id).await?;

            let source_data_raw: Option<String> = sqlx::query_scalar(
                "SELECT data FROM spaces_semantic_nodes WHERE space_id=$1 AND id=$2",
            )
            .bind(space_id)
            .bind(&source_node_id)
            .fetch_optional(&mut **tx)
            .await
            .map_err(db::sql_error)?;
            let source_data_raw = source_data_raw.ok_or_else(|| {
                AppError::invalid(format!(
                    "provenance-source-unavailable: source node {source_node_id} no longer exists in this Space"
                ))
            })?;
            let source_data: Value =
                serde_json::from_str(&source_data_raw).map_err(db::json_error)?;
            let current_revision = source_data
                .get("sourceRevision")
                .and_then(Value::as_str)
                .or_else(|| source_data.get("knowledgeRevision").and_then(Value::as_str))
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .ok_or_else(|| {
                    AppError::invalid(format!(
                        "provenance-source-revision-unavailable: source node {source_node_id} has no current revision"
                    ))
                })?
                .to_owned();

            let quote = match input.quote.as_deref() {
                Some(updated) => {
                    validation::validate_quote(updated)?;
                    updated.to_owned()
                }
                None => existing_quote,
            };
            let mut next_locator: Value =
                serde_json::from_str(&raw_locator).map_err(db::json_error)?;
            if let Some(obj) = next_locator.as_object_mut() {
                obj.insert(
                    "sourceRevision".into(),
                    Value::String(current_revision.clone()),
                );
                if input.quote.is_some() {
                    if let Some(quote_obj) = obj.get_mut("quote").and_then(Value::as_object_mut) {
                        quote_obj.insert("exact".into(), Value::String(quote.clone()));
                    }
                }
            }
            locator::validate(&next_locator, Some(&current_revision))?;

            let superseded_ids: Vec<String> = sqlx::query_scalar(
                "SELECT id FROM spaces_provenance \
                 WHERE space_id=$1 AND target_kind=$2 AND target_id=$3 \
                   AND source_node_id=$4 AND status='active'",
            )
            .bind(space_id)
            .bind(&target_kind)
            .bind(&target_id)
            .bind(&source_node_id)
            .fetch_all(&mut **tx)
            .await
            .map_err(db::sql_error)?;
            sqlx::query(
                "UPDATE spaces_provenance SET status='superseded', updated_at=$1 \
                 WHERE space_id=$2 AND target_kind=$3 AND target_id=$4 \
                   AND source_node_id=$5 AND status='active'",
            )
            .bind(now)
            .bind(space_id)
            .bind(&target_kind)
            .bind(&target_id)
            .bind(&source_node_id)
            .execute(&mut **tx)
            .await
            .map_err(db::sql_error)?;
            for old_id in superseded_ids {
                events::append(
                    tx,
                    events::KnowledgeEvent::new(
                        space_id,
                        events::EventEntity::new("provenance", &old_id),
                        "superseded",
                        actor,
                        &json!({}),
                        now,
                    ),
                )
                .await?;
            }

            let new_id = Uuid::new_v4().to_string();
            sqlx::query(
                "INSERT INTO spaces_provenance(\
                   id, space_id, target_kind, target_id, source_node_id, locator, source_revision, \
                   quote, status, actor_kind, actor_id, created_at, updated_at\
                 ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'active',$9,$10,$11,$11)",
            )
            .bind(&new_id)
            .bind(space_id)
            .bind(&target_kind)
            .bind(&target_id)
            .bind(&source_node_id)
            .bind(sqlx::types::Json(&next_locator))
            .bind(&current_revision)
            .bind(&quote)
            .bind(principal.kind.event_actor_kind())
            .bind(&principal.id)
            .bind(now)
            .execute(&mut **tx)
            .await
            .map_err(db::sql_error)?;

            let mut payload = json!({
                "targetKind": target_kind,
                "targetId": target_id,
                "reverifiedFrom": provenance_id,
            });
            if let Some(reason) = reason {
                payload["reason"] = Value::String(reason.to_owned());
            }
            events::append(
                tx,
                events::KnowledgeEvent::new(
                    space_id,
                    events::EventEntity::new("provenance", &new_id),
                    "created",
                    actor,
                    &payload,
                    now,
                ),
            )
            .await?;

            Ok(json!({
                "provenanceId": provenance_id,
                "newProvenanceId": new_id,
                "decision": "reverify",
                "status": "active",
                "sourceRevision": current_revision,
                "principal": { "kind": principal.kind, "id": principal.id },
            }))
        }
    }
}
