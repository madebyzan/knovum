use std::collections::BTreeSet;

use sha2::{Digest, Sha256};
use sqlx::SqlitePool;
use tauri::AppHandle;

pub(crate) use super::capture_commit::{cleanup_asset, find_duplicate_website_in_tx};
use super::{
    capture_commit::{finalize_prepared_capture, CommitCaptureParams},
    contracts::{BinaryCaptureRequest, CaptureContent, CaptureOutcome, CaptureRequest},
    media_payload, payload,
    url_normalize::normalize_url,
};
use crate::{
    foundation::{
        app_error::{AppError, AppErrorCode},
        local_http::StreamedBodyFile,
    },
    spaces::{db, structure},
};

/// Validates target Space authorization, tags, and idempotency key before streaming a binary
/// upload body to disk so unauthorized or malformed requests fail immediately without disk I/O.
pub(crate) async fn preflight_binary_capture(
    app: &AppHandle,
    actor_id: &str,
    allowed_space_ids: Option<&BTreeSet<String>>,
    request: &BinaryCaptureRequest,
) -> Result<(), AppError> {
    let pool = db::pool(app).await?;
    resolve_target_space(pool, request.space_id.as_deref(), allowed_space_ids).await?;
    scoped_mutation_id(actor_id, request.idempotency_key.as_deref())?;
    payload::sanitize_tags(&request.tags)?;
    Ok(())
}

pub(crate) async fn capture_into_space(
    app: &AppHandle,
    actor_id: &str,
    allowed_space_ids: Option<&BTreeSet<String>>,
    request: CaptureRequest,
) -> Result<CaptureOutcome, AppError> {
    let pool = db::pool(app).await?;
    let space_id =
        resolve_target_space(pool, request.space_id.as_deref(), allowed_space_ids).await?;
    let section_id = normalize_optional_id(request.section_id.as_deref());
    let mutation_id = scoped_mutation_id(actor_id, request.idempotency_key.as_deref())?;
    let request_digest = structure::receipts::digest(&(&space_id, &request))?;
    let dedup_url = if request.deduplicate {
        payload::extract_dedup_url(&request.content)?
    } else {
        None
    };
    let source_website_url = extract_selection_source_url(&request.content)?;

    // Only precheck when `payload::prepare` performs external/disk I/O (Image download or Code asset write);
    // pure-CPU payloads (Webpage/Selection/Note) check idempotency/dedup once inside the write transaction.
    let prepare_has_io = matches!(
        request.content,
        CaptureContent::Image { .. } | CaptureContent::Code { .. }
    );
    if prepare_has_io {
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
    }

    let prepared = payload::prepare(
        app,
        request.title.as_deref(),
        &request.tags,
        request.content,
    )
    .await?;
    finalize_prepared_capture(
        app,
        pool,
        prepared,
        CommitCaptureParams {
            space_id: &space_id,
            section_id: section_id.as_deref(),
            actor_id,
            mutation_id: mutation_id.as_deref(),
            request_digest: &request_digest,
            source_website_url: source_website_url.as_deref(),
        },
        dedup_url.as_deref(),
    )
    .await
}

pub(crate) async fn capture_binary_into_space(
    app: &AppHandle,
    actor_id: &str,
    allowed_space_ids: Option<&BTreeSet<String>>,
    request: BinaryCaptureRequest,
    streamed: StreamedBodyFile,
) -> Result<CaptureOutcome, AppError> {
    // `StreamedBodyFile` is an RAII guard: any early `?` or replay return automatically deletes the temp file.
    let pool = db::pool(app).await?;
    let space_id =
        resolve_target_space(pool, request.space_id.as_deref(), allowed_space_ids).await?;
    let section_id = normalize_optional_id(request.section_id.as_deref());
    let mutation_id = scoped_mutation_id(actor_id, request.idempotency_key.as_deref())?;
    let request_digest = structure::receipts::digest(&(
        &space_id,
        &section_id,
        &request.title,
        &request.file_name,
        &request.tags,
        &request.content_type,
        &streamed.sha256,
    ))?;

    if let Some(existing) = precheck_replay_or_duplicate(
        pool,
        &space_id,
        mutation_id.as_deref(),
        &request_digest,
        None,
    )
    .await?
    {
        return Ok(existing);
    }

    let prepared = media_payload::finalize_streamed_capture(
        streamed,
        request.title.as_deref(),
        &request.tags,
        &request.content_type,
        request.file_name,
    )
    .await?;
    finalize_prepared_capture(
        app,
        pool,
        prepared,
        CommitCaptureParams {
            space_id: &space_id,
            section_id: section_id.as_deref(),
            actor_id,
            mutation_id: mutation_id.as_deref(),
            request_digest: &request_digest,
            source_website_url: None,
        },
        None,
    )
    .await
}

fn normalize_optional_id(raw: Option<&str>) -> Option<String> {
    raw.map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

fn extract_selection_source_url(content: &CaptureContent) -> Result<Option<String>, AppError> {
    let CaptureContent::Selection {
        source_url: Some(raw),
        ..
    } = content
    else {
        return Ok(None);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    Ok(Some(normalize_url(trimmed)?))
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
        if let Some(mut previous) =
            structure::receipts::find_typed::<CaptureOutcome>(&mut tx, key, request_digest).await?
        {
            previous.already_exists = true;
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
    if let Some(id) = requested.map(str::trim).filter(|id| !id.is_empty()) {
        // Check client allowlist BEFORE querying SQLite so unauthorized callers cannot probe Space existence.
        if let Some(allowed) = allowed_space_ids {
            if !allowed.contains(id) {
                return Err(AppError::new(
                    AppErrorCode::Forbidden,
                    "Client is not authorized to capture into this Space",
                ));
            }
        }
        let exists: Option<String> =
            sqlx::query_scalar("SELECT id FROM spaces WHERE id=$1 AND archived_at IS NULL")
                .bind(id)
                .fetch_optional(pool)
                .await
                .map_err(db::sql_error)?;
        return exists.ok_or_else(|| AppError::invalid("Target Space not found or is archived"));
    }
    let inbox: Option<String> = sqlx::query_scalar(
        "SELECT id FROM spaces WHERE kind='inbox' AND archived_at IS NULL LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?;
    let space_id = inbox.ok_or_else(|| AppError::invalid("Inbox Space not found"))?;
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
