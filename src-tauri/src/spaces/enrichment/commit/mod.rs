use serde_json::Value;
use sqlx::Row;
use tauri::AppHandle;

use crate::foundation::app_error::AppError;
use crate::spaces::{
    db,
    knowledge::{chunk_store, indexing::KnowledgeChunkInput, revision},
    structure::node_updates::{self, NodeContentChange},
};

pub(in crate::spaces) struct PublicationGuard<'a> {
    pub source_revision: Option<&'a str>,
    pub job_id: Option<&'a str>,
    pub media_knowledge: Option<&'a Value>,
    pub cancellation: Option<&'a tokio_util::sync::CancellationToken>,
}

/// Merge only fields owned by an enrichment into the current aggregate, in one write transaction.
/// Both source replacement and deletion invalidate an in-flight result before it can be published.
pub(in crate::spaces) async fn publish(
    app: &AppHandle,
    space_id: &str,
    node_id: &str,
    guard: PublicationGuard<'_>,
    fields: serde_json::Map<String, Value>,
    chunks: Option<Vec<KnowledgeChunkInput>>,
) -> Result<Value, AppError> {
    let cancellation = guard.cancellation;
    let mut tx = db::begin_write(db::pool(app).await?).await?;
    let current =
        publish_in_transaction(&mut tx, (space_id, node_id), guard, fields, chunks).await?;
    if cancellation.is_some_and(|token| token.is_cancelled()) {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::EnrichmentCancelled,
            "Publication was cancelled",
        ));
    }
    tx.commit().await.map_err(db::sql_error)?;
    Ok(current)
}

/// Recognized text joins the node's source text rather than replacing it, and a new reading replaces
/// only the passages recognition wrote. The record and its passages commit together, so a node with a
/// record has its text and a node without one is simply read again.
pub(in crate::spaces) async fn publish_text_recognition(
    app: &AppHandle,
    (space_id, node_id): (&str, &str),
    guard: PublicationGuard<'_>,
    record: Value,
    chunks: Vec<KnowledgeChunkInput>,
) -> Result<Value, AppError> {
    let fields = serde_json::Map::from_iter([("textRecognition".to_owned(), record)]);
    let mut tx = db::begin_write(db::pool(app).await?).await?;
    let current = publish_in_transaction(&mut tx, (space_id, node_id), guard, fields, None).await?;
    let now = crate::foundation::clock::unix_time_millis()?;
    chunk_store::replace_role(
        &mut tx,
        (space_id, node_id),
        ("source", super::recognized_text::RECOGNIZED_TEXT_ROLE),
        &chunks,
        now,
    )
    .await?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(current)
}

pub(in crate::spaces::enrichment) fn validate_media_knowledge_input(
    current: &Value,
    expected: &Value,
) -> Result<(), String> {
    if current != expected {
        return Err(
            "Media knowledge changed while processing; the generated result was not saved".into(),
        );
    }
    Ok(())
}

pub(in crate::spaces) async fn publish_in_transaction(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    (space_id, node_id): (&str, &str),
    guard: PublicationGuard<'_>,
    fields: serde_json::Map<String, Value>,
    chunks: Option<Vec<KnowledgeChunkInput>>,
) -> Result<Value, AppError> {
    if guard.cancellation.is_some_and(|token| token.is_cancelled()) {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::EnrichmentCancelled,
            "Publication was cancelled",
        ));
    }
    let PublicationGuard {
        source_revision,
        job_id,
        media_knowledge,
        cancellation,
    } = guard;
    let row = sqlx::query(
        "SELECT data FROM spaces_nodes WHERE space_id=$1 AND id=$2 AND deleted_at IS NULL",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?
    .ok_or("Enrichment target no longer exists")?;
    let raw: String = row.try_get("data").map_err(db::sql_error)?;
    let mut current: Value = serde_json::from_str(&raw).map_err(db::json_error)?;
    let expected_payload = current.clone();
    if let Some(expected) = media_knowledge {
        validate_media_knowledge_input(&current["mediaKnowledge"], expected)?;
    }
    let current_revision = if job_id.is_some() && fields.contains_key("visualKnowledge") {
        super::revision::visual_revision(&current)?
    } else if fields.contains_key("textRecognition") {
        super::revision::recognition_revision(&current)?
    } else {
        current
            .get("sourceRevision")
            .and_then(Value::as_str)
            .map(str::to_owned)
    };
    if current_revision.as_deref() != source_revision {
        return Err(AppError::new(
            crate::foundation::app_error::AppErrorCode::EnrichmentSourceObsolete,
            "Source revision is obsolete",
        ));
    }
    if let Some(id) = job_id {
        let live: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spaces_enrichment_jobs WHERE id=$1 AND space_id=$2 AND node_id=$3 AND source_revision=$4 AND status='running'")
            .bind(id).bind(space_id).bind(node_id).bind(source_revision)
            .fetch_one(&mut **tx).await.map_err(db::sql_error)?;
        if live != 1 {
            return Err("Enrichment job is no longer running".into());
        }
    }
    let object = current
        .as_object_mut()
        .ok_or("Node data must be an object")?;
    for (key, value) in fields {
        if value.is_null() {
            object.remove(&key);
        } else {
            object.insert(key, value);
        }
    }
    // Replacing the source passages discards those recognition added to them, so its record goes
    // with them and the node is read again.
    if chunks.is_some() {
        object.remove("textRecognition");
    }
    revision::apply(&mut current)?;
    let now = crate::foundation::clock::unix_time_millis()?;
    node_updates::update_many_in_transaction(
        tx,
        space_id,
        &[NodeContentChange {
            id: node_id.into(),
            expected_content: expected_payload,
            data: current.clone(),
            source_chunks: chunks,
        }],
        crate::spaces::knowledge::events::EventActor::new("system", None),
        now,
    )
    .await?;
    sqlx::query("UPDATE spaces SET updated_at=$1 WHERE id=$2")
        .bind(now)
        .bind(space_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    if cancellation.is_some_and(|token| token.is_cancelled()) {
        return Err("Enrichment publication was cancelled".into());
    }
    Ok(current)
}

#[cfg(test)]
pub(in crate::spaces::enrichment) mod tests;
