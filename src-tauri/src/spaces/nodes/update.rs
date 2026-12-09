use crate::foundation::app_error::AppError;
use serde_json::Value;
use sqlx::Row;
use tauri::{AppHandle, Runtime};

use super::{
    contracts::{NodeContentChange, UpdateNodesRequest, UpdateNodesResponse},
    derived::{changed_top_level_fields, field_changed, generated_chunks, media_chunks},
    space_timestamp::touch_updated_at,
};
use crate::spaces::{
    db,
    enrichment::jobs,
    knowledge::{chunk_store, events},
};

pub(in crate::spaces) async fn update_many<R: Runtime>(
    app: &AppHandle<R>,
    mut request: UpdateNodesRequest,
) -> Result<UpdateNodesResponse, AppError> {
    if request.changes.is_empty() {
        return Ok(UpdateNodesResponse {
            nodes: Vec::new(),
            edit_snapshot: None,
            relations: None,
        });
    }
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    for change in &mut request.changes {
        let kind = change.data["kind"]
            .as_str()
            .ok_or("Node kind is required")?
            .to_owned();
        crate::spaces::knowledge::validation::normalize_node(
            &mut tx,
            &request.space_id,
            &kind,
            &mut change.data,
        )
        .await?;
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    let edit_snapshot = update_many_in_transaction(
        &mut tx,
        &request.space_id,
        &request.changes,
        events::EventActor::new("human", None),
        now,
    )
    .await?;
    let has_wikilink_sources = request.changes.iter().any(|change| {
        change.data["kind"]
            .as_str()
            .is_some_and(crate::spaces::knowledge::wikilinks::extract::is_wikilink_source_kind)
    });
    let relations = if has_wikilink_sources {
        Some(
            crate::spaces::queries::relations::list_in_transaction(&mut tx, &request.space_id)
                .await?,
        )
    } else {
        None
    };
    touch_updated_at(&mut tx, &request.space_id, now).await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(UpdateNodesResponse {
        nodes: request
            .changes
            .into_iter()
            .map(|change| super::contracts::CommittedNodeContent {
                id: change.id,
                data: change.data,
            })
            .collect(),
        edit_snapshot,
        relations,
    })
}

pub(in crate::spaces) async fn update_many_in_transaction(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    changes: &[NodeContentChange],
    actor: events::EventActor<'_>,
    now: i64,
) -> Result<Option<crate::spaces::structure::SpaceEditSnapshotResponse>, AppError> {
    for change in changes {
        apply_node_change(tx, space_id, change, actor, now).await?;
    }
    super::content_size::sync_changed_in_transaction(tx, space_id, changes).await
}

async fn apply_node_change(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    change: &NodeContentChange,
    actor: events::EventActor<'_>,
    now: i64,
) -> Result<(), AppError> {
    let row = sqlx::query("SELECT kind, data FROM spaces_nodes WHERE space_id = $1 AND id = $2 AND deleted_at IS NULL")
        .bind(space_id)
        .bind(&change.id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(db::sql_error)?
        .ok_or_else(|| format!("Space node {} was not found", change.id))?;
    let kind: String = row.try_get("kind").map_err(db::sql_error)?;
    let previous_payload_json: String = row.try_get("data").map_err(db::sql_error)?;
    let before: Value = serde_json::from_str(&previous_payload_json).map_err(db::json_error)?;
    if !json_values_equal(&before, &change.expected_content) {
        // The Renderer recovers from a stale node by re-reading the projection, so it decides on
        // this stable code rather than on the wording of the message.
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::NodeContentStale,
            format!(
                "Space node {} changed before this edit was saved",
                change.id
            ),
        ));
    }
    let object_type_id =
        crate::spaces::knowledge::validation::validate_node(tx, space_id, &kind, &change.data)
            .await?;
    let revision_changed = field_changed(&before, &change.data, "knowledgeRevision");
    let source_revision_changed = field_changed(&before, &change.data, "sourceRevision");
    if revision_changed {
        chunk_store::detach_canonical(tx, space_id, &change.id).await?;
    }
    sqlx::query("UPDATE spaces_nodes SET object_type_id = $1, data = $2, updated_at = $3 WHERE space_id = $4 AND id = $5")
        .bind(object_type_id)
        .bind(sqlx::types::Json(&change.data))
        .bind(now)
        .bind(space_id)
        .bind(&change.id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    if let Some(source) = change.source_chunks.as_deref() {
        chunk_store::replace(tx, space_id, &change.id, "source", source, now).await?;
    } else if source_revision_changed {
        chunk_store::clear(tx, space_id, &change.id, "source").await?;
    }
    if revision_changed {
        let derived = generated_chunks(&change.data)?;
        chunk_store::replace(tx, space_id, &change.id, "derived", &derived, now).await?;
    }
    if crate::spaces::knowledge::wikilinks::extract::is_wikilink_source_kind(&kind)
        && (field_changed(&before, &change.data, "tiptapContent")
            || field_changed(&before, &change.data, "text"))
    {
        crate::spaces::knowledge::wikilinks::sync::sync_for_node(
            tx,
            space_id,
            &change.id,
            &kind,
            &change.data,
            now,
        )
        .await?;
    }
    if field_changed(&before, &change.data, "title") {
        let mut changed_titles = Vec::new();
        for payload in [&before, &change.data] {
            if let Some(title) = payload
                .get("title")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
            {
                changed_titles.push(title.to_owned());
            }
        }
        crate::spaces::knowledge::wikilinks::sync::reconcile_unresolved_for_titles(
            tx,
            space_id,
            &changed_titles,
            now,
        )
        .await?;
    }
    if field_changed(&before, &change.data, "mediaKnowledge") || source_revision_changed {
        let media = media_chunks(&change.data)?;
        let current_media = change
            .data
            .get("mediaKnowledge")
            .and_then(|value| value.get("sourceRevision"))
            .and_then(Value::as_str)
            == change.data.get("sourceRevision").and_then(Value::as_str);
        if current_media {
            chunk_store::replace(tx, space_id, &change.id, "media", &media, now).await?;
        } else {
            chunk_store::clear(tx, space_id, &change.id, "media").await?;
        }
    }
    events::append(
        tx,
        events::KnowledgeEvent::new(
            space_id,
            events::EventEntity::new("node", &change.id),
            "updated",
            actor,
            &serde_json::json!({
                "changedFields": changed_top_level_fields(&before, &change.data),
            }),
            now,
        ),
    )
    .await?;
    events::append_object_status_transition(
        tx,
        space_id,
        &change.id,
        &before,
        &change.data,
        actor,
        now,
    )
    .await?;
    let enrichment_changed = source_revision_changed
        || jobs::revision::visual_revision(&before)?
            != jobs::revision::visual_revision(&change.data)?
        || [
            "processingState",
            "mediaAnalysis",
            "mediaKnowledge",
            "visualKnowledge",
            "documentCoverage",
            "textRecognition",
        ]
        .iter()
        .any(|field| field_changed(&before, &change.data, field));
    if enrichment_changed {
        jobs::intent::synchronize_for_node(tx, space_id, &change.id, &change.data, now).await?;
    }
    Ok(())
}

/// Compares JSON values by mathematical numeric equality so Rust floats serialized as `0.0` / `1.0`
/// (e.g. waveform peaks, transcript confidence scores, transform scale/opacity) match JavaScript
/// IPC round-trips (`0` / `1`) without falsely tripping optimistic-lock conflict checks.
fn json_values_equal(left: &Value, right: &Value) -> bool {
    match (left, right) {
        (Value::Number(a), Value::Number(b)) => json_numbers_equal(a, b),
        (Value::Array(a), Value::Array(b)) => {
            a.len() == b.len() && a.iter().zip(b).all(|(x, y)| json_values_equal(x, y))
        }
        (Value::Object(a), Value::Object(b)) => {
            a.len() == b.len()
                && a.iter()
                    .all(|(k, v)| b.get(k).is_some_and(|other| json_values_equal(v, other)))
        }
        _ => left == right,
    }
}

fn json_numbers_equal(left: &serde_json::Number, right: &serde_json::Number) -> bool {
    if left == right {
        return true;
    }
    if let (Some(a), Some(b)) = (left.as_i64(), right.as_i64()) {
        return a == b;
    }
    if let (Some(a), Some(b)) = (left.as_u64(), right.as_u64()) {
        return a == b;
    }
    matches!((left.as_f64(), right.as_f64()), (Some(a), Some(b)) if a == b)
}
