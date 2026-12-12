mod desktop_tasks;
mod execution;
pub(crate) use desktop_tasks::snapshot as desktop_tasks;
pub(crate) mod intent;
pub(crate) mod job;
mod persistence;
pub(super) mod recognition_source;
pub(crate) mod requests;
pub(crate) mod revision;
pub(crate) mod scheduler;

#[cfg(test)]
mod tests;

#[cfg(any(test, feature = "contract-codegen"))]
pub use job::EnrichmentJobState;
pub use job::{EnqueueEnrichmentJobRequest, EnrichmentJobProjection};

use tauri::{AppHandle, Runtime};

use crate::foundation::app_error::AppError;
use crate::spaces::db;
use job::{FROM_CANCELLABLE, FROM_RUNNING, STATUS_CANCELLED, STATUS_FAILED, STATUS_SUCCEEDED};

#[tauri::command]
pub async fn cancel_enrichment_job<R: Runtime>(
    app: AppHandle<R>,
    job_id: String,
) -> Result<(), AppError> {
    // The row is cancelled before the token is signalled so the execution being stopped cannot race
    // its own failure write in first. Failed jobs can also be cancelled to dismiss them from Tasks.
    set_status(&app, &job_id, FROM_CANCELLABLE, STATUS_CANCELLED, None).await?;
    signal_job_cancellation(&job_id)?;
    Ok(())
}

#[tauri::command]
pub async fn cancel_enrichment_jobs<R: Runtime>(
    app: AppHandle<R>,
    job_ids: Vec<String>,
) -> Result<usize, AppError> {
    let unique_ids = normalize_job_ids(job_ids);
    if unique_ids.is_empty() {
        return Ok(0);
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(&app).await?;
    let cancelled = persistence::set_status_batch(
        pool,
        &unique_ids,
        FROM_CANCELLABLE,
        STATUS_CANCELLED,
        None,
        now,
    )
    .await?;
    for job_id in &unique_ids {
        signal_job_cancellation(job_id)?;
    }
    Ok(cancelled)
}

fn signal_job_cancellation(job_id: &str) -> Result<(), AppError> {
    crate::ai::executions::cancel(job_id)?;
    crate::spaces::assets::transcription::cancel_transcription(job_id)?;
    Ok(())
}

pub(crate) fn normalize_job_ids(job_ids: Vec<String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::with_capacity(job_ids.len());
    let mut normalized = Vec::with_capacity(job_ids.len());
    for raw in job_ids {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let owned = trimmed.to_owned();
        if seen.insert(owned.clone()) {
            normalized.push(owned);
        }
    }
    normalized
}

#[tauri::command]
pub async fn list_actionable_enrichment_jobs<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Vec<EnrichmentJobProjection>, AppError> {
    let pool = db::pool(&app).await?;
    Ok((persistence::list_actionable_projection(pool, None).await)?)
}

pub(crate) async fn reconcile_interrupted(app: &tauri::AppHandle) -> Result<(), String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(app).await?;
    persistence::reconcile_interrupted(pool, now).await?;
    intent::enqueue_missing_recognition(pool, now).await
}

async fn set_status<R: Runtime>(
    app: &AppHandle<R>,
    job_id: &str,
    from: &'static str,
    status: &str,
    error: Option<String>,
) -> Result<bool, String> {
    if job_id.trim().is_empty() {
        return Err("Enrichment job id is required".to_owned());
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(app).await?;
    persistence::set_status(pool, job_id, from, status, error, now).await
}

fn validate_request(request: &EnqueueEnrichmentJobRequest) -> Result<(), String> {
    if request.space_id.trim().is_empty()
        || request.node_id.trim().is_empty()
        || request.source_revision.trim().is_empty()
    {
        return Err("Enrichment job requires space, node and source revision".to_owned());
    }
    Ok(())
}

async fn claim<R: Runtime>(
    app: &AppHandle<R>,
    job_id: &str,
    request: &EnqueueEnrichmentJobRequest,
) -> Result<bool, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(app).await?;
    persistence::claim_job(pool, job_id, request, now).await
}

async fn mark_succeeded<R: Runtime>(app: &AppHandle<R>, job_id: &str) -> Result<bool, String> {
    set_status(app, job_id, FROM_RUNNING, STATUS_SUCCEEDED, None).await
}

/// A run that stops for configuration still to be completed waits for it; anything else failed.
async fn mark_unfinished<R: Runtime>(
    app: &AppHandle<R>,
    job_id: &str,
    error: &AppError,
) -> Result<bool, String> {
    if !error.is_not_configured() {
        return mark_failed(app, job_id, error.to_string()).await;
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(app).await?;
    persistence::defer_for_configuration(pool, job_id, error.to_string(), now).await
}

async fn mark_failed<R: Runtime>(
    app: &AppHandle<R>,
    job_id: &str,
    error: String,
) -> Result<bool, String> {
    set_status(app, job_id, FROM_RUNNING, STATUS_FAILED, Some(error)).await
}
