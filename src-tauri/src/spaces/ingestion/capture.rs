use std::collections::BTreeSet;

use sha2::{Digest, Sha256};
use sqlx::{Row, Sqlite, SqlitePool, Transaction};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use super::{
    contracts::{CaptureOutcome, CaptureRequest},
    payload::{self, PreparedCapture},
    url_normalize::normalize_url,
};
use crate::{
    foundation::app_error::{AppError, AppErrorCode},
    spaces::{
        db,
        knowledge::events::EventActor,
        nodes::{self, contracts::InsertNode},
        structure::{self, SizingMode},
    },
};

pub(crate) async fn capture_into_space(
    app: &AppHandle,
    actor_id: &str,
    allowed_space_ids: Option<&BTreeSet<String>>,
    request: CaptureRequest,
) -> Result<CaptureOutcome, AppError> {
    let pool = db::pool(app).await?;
    let space_id =
        resolve_target_space(pool, request.space_id.as_deref(), allowed_space_ids).await?;
    let mutation_id = scoped_mutation_id(actor_id, request.idempotency_key.as_deref())?;
    let request_digest = structure::receipts::digest(&(&space_id, &request))?;
    let dedup_url = if request.deduplicate {
        payload::extract_dedup_url(&request.content)?
    } else {
        None
    };

    // Fast pre-check before writing asset files or fetching remote images.
    if let Some(existing) = precheck_replay_or_duplicate(
        pool,
        &space_id,
        mutation_id.as_deref(),
        &request_digest,
        dedup_url.as_deref(),
    )
    .await?
    {
        return Ok(existing);
    }

    let prepared = payload::prepare(
        app,
        request.title.as_deref(),
        &request.tags,
        request.content,
    )
    .await?;
    let created_asset = prepared.created_asset_path.clone();
    let now = crate::foundation::clock::unix_time_millis()?;
    let commit_result = async {
        let mut tx = db::begin_write(pool).await?;
        if let Some(ref key) = mutation_id {
            if let Some(previous) =
                structure::receipts::find_typed::<CaptureOutcome>(&mut tx, key, &request_digest)
                    .await?
            {
                return Ok(previous);
            }
        }
        if let Some(ref normalized_url) = dedup_url {
            if let Some(existing) =
                find_duplicate_website_in_tx(&mut tx, &space_id, normalized_url).await?
            {
                return Ok(existing);
            }
        }
        let outcome = commit_prepared(
            &mut tx,
            &space_id,
            actor_id,
            prepared,
            mutation_id.as_deref(),
            &request_digest,
            now,
        )
        .await?;
        tx.commit().await.map_err(db::sql_error)?;
        Ok::<_, AppError>(outcome)
    }
    .await;

    match commit_result {
        Ok(outcome) => {
            if outcome.already_exists {
                cleanup_asset(created_asset).await;
            } else {
                let _ = app.emit(
                    crate::foundation::tauri_events::SPACES_EXTERNAL_CHANGED,
                    &space_id,
                );
            }
            Ok(outcome)
        }
        Err(error) => {
            cleanup_asset(created_asset).await;
            Err(error)
        }
    }
}

fn scoped_mutation_id(actor_id: &str, raw_key: Option<&str>) -> Result<Option<String>, AppError> {
    let Some(trimmed) = raw_key.map(str::trim).filter(|key| !key.is_empty()) else {
        return Ok(None);
    };
    if trimmed.encode_utf16().count() > 256 {
        return Err(AppError::invalid(
            "idempotencyKey exceeds maximum length of 256 characters",
        ));
    }
    let mut hasher = Sha256::new();
    hasher.update(actor_id.as_bytes());
    hasher.update(b":");
    hasher.update(trimmed.as_bytes());
    let digest = hex::encode(hasher.finalize());
    Ok(Some(format!("ingest:{}", &digest[..32])))
}

async fn precheck_replay_or_duplicate(
    pool: &SqlitePool,
    space_id: &str,
    mutation_id: Option<&str>,
    request_digest: &str,
    dedup_url: Option<&str>,
) -> Result<Option<CaptureOutcome>, AppError> {
    if mutation_id.is_none() && dedup_url.is_none() {
        return Ok(None);
    }
    let mut tx = pool.begin().await.map_err(db::sql_error)?;
    if let Some(key) = mutation_id {
        if let Some(previous) =
            structure::receipts::find_typed::<CaptureOutcome>(&mut tx, key, request_digest).await?
        {
            return Ok(Some(previous));
        }
    }
    if let Some(normalized_url) = dedup_url {
        if let Some(existing) =
            find_duplicate_website_in_tx(&mut tx, space_id, normalized_url).await?
        {
            return Ok(Some(existing));
        }
    }
    Ok(None)
}

async fn resolve_target_space(
    pool: &SqlitePool,
    requested: Option<&str>,
    allowed_space_ids: Option<&BTreeSet<String>>,
) -> Result<String, AppError> {
    let space_id = if let Some(id) = requested.map(str::trim).filter(|id| !id.is_empty()) {
        let exists: Option<String> =
            sqlx::query_scalar("SELECT id FROM spaces WHERE id=$1 AND archived_at IS NULL")
                .bind(id)
                .fetch_optional(pool)
                .await
                .map_err(db::sql_error)?;
        exists.ok_or_else(|| AppError::invalid("Target Space not found or is archived"))?
    } else {
        let inbox: Option<String> = sqlx::query_scalar(
            "SELECT id FROM spaces WHERE kind='inbox' AND archived_at IS NULL LIMIT 1",
        )
        .fetch_optional(pool)
        .await
        .map_err(db::sql_error)?;
        inbox.ok_or_else(|| AppError::invalid("Inbox Space not found"))?
    };
    if let Some(allowed) = allowed_space_ids {
        if !allowed.contains(&space_id) {
            return Err(AppError::new(
                AppErrorCode::Forbidden,
                "Client is not authorized to capture into this Space",
            ));
        }
    }
    Ok(space_id)
}

async fn find_duplicate_website_in_tx(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    normalized_url: &str,
) -> Result<Option<CaptureOutcome>, AppError> {
    let rows = sqlx::query(
        "SELECT id, \
                json_extract(data, '$.title') AS title, \
                json_extract(data, '$.url') AS url, \
                json_extract(data, '$.canonicalUrl') AS canonical_url, \
                json_extract(data, '$.knowledgeRevision') AS knowledge_revision \
         FROM spaces_nodes \
         WHERE space_id=$1 AND kind='website' AND deleted_at IS NULL \
         ORDER BY updated_at DESC",
    )
    .bind(space_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    for row in rows {
        let url: Option<String> = row.try_get("url").map_err(db::sql_error)?;
        let canonical: Option<String> = row.try_get("canonical_url").map_err(db::sql_error)?;
        let matches = [url.as_deref(), canonical.as_deref()]
            .into_iter()
            .flatten()
            .filter_map(|candidate| normalize_url(candidate).ok())
            .any(|candidate| candidate == normalized_url);
        if matches {
            return Ok(Some(CaptureOutcome {
                node_id: row.try_get("id").map_err(db::sql_error)?,
                space_id: space_id.to_owned(),
                kind: "website".into(),
                title: row
                    .try_get::<Option<String>, _>("title")
                    .map_err(db::sql_error)?
                    .unwrap_or_default(),
                already_exists: true,
                edit_revision: None,
                knowledge_revision: row.try_get("knowledge_revision").map_err(db::sql_error)?,
            }));
        }
    }
    Ok(None)
}

#[allow(clippy::too_many_arguments)]
async fn commit_prepared(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    actor_id: &str,
    prepared: PreparedCapture,
    mutation_id: Option<&str>,
    request_digest: &str,
    now: i64,
) -> Result<CaptureOutcome, AppError> {
    let (mut snapshot, revision) = structure::repository::load_in_transaction(tx, space_id).await?;
    let (x, y) = structure::place_new_content(
        &snapshot.structure,
        &snapshot.layouts,
        prepared.width,
        prepared.height,
    )?;
    let node_id = Uuid::new_v4().to_string();
    let mut node = InsertNode {
        id: node_id.clone(),
        kind: prepared.kind.into(),
        initial_x: x,
        initial_y: y,
        width: prepared.width,
        height: prepared.height,
        sizing_mode: SizingMode::Content,
        appearance: None,
        file_subpath: None,
        data: prepared.data,
        source_chunks: Vec::new(),
    };
    crate::spaces::knowledge::validation::normalize_node(tx, space_id, &node.kind, &mut node.data)
        .await?;
    let before = structure::history::capture(tx, space_id, &snapshot).await?;
    let selection =
        structure::creation::append_content(&mut snapshot, std::slice::from_ref(&node), None)?;
    nodes::insert_rows_with_actor(
        tx,
        space_id,
        std::slice::from_ref(&node),
        EventActor::new("external_agent", Some(actor_id)),
        now,
    )
    .await?;
    let edit_revision =
        structure::repository::save_in_transaction(tx, space_id, revision, None, &mut snapshot)
            .await?;
    let after = structure::history::capture(tx, space_id, &snapshot).await?;
    structure::history::record(tx, space_id, &before, &after).await?;
    let outcome = CaptureOutcome {
        node_id,
        space_id: space_id.to_owned(),
        kind: prepared.kind.into(),
        title: prepared.title,
        already_exists: false,
        edit_revision: Some(edit_revision),
        knowledge_revision: node.data["knowledgeRevision"].as_str().map(str::to_owned),
    };
    if let Some(key) = mutation_id {
        structure::receipts::insert_typed(
            tx,
            key,
            space_id,
            request_digest,
            edit_revision,
            &selection,
            &outcome,
        )
        .await?;
    }
    nodes::touch_updated_at(tx, space_id, now).await?;
    Ok(outcome)
}

async fn cleanup_asset(path: Option<String>) {
    let Some(asset_path) = path else {
        return;
    };
    let _ = crate::foundation::blocking::run(move || {
        let _ = std::fs::remove_file(asset_path);
        Ok::<_, String>(())
    })
    .await;
}
