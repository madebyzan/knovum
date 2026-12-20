use knovum_vector_index::{CompactionMode, KnowledgeVectorIndex, KnowledgeVectorTable};
use sqlx::{FromRow, SqlitePool};

use super::{invalidation_outbox, predicates::escape_sql_literal};
use crate::KnowledgeRuntime;
use knovum_spaces_db as db;

static CLEANUP: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static PENDING: tokio::sync::Notify = tokio::sync::Notify::const_new();

const HISTORY_RETENTION_MS: i64 = 7 * 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL: std::time::Duration = std::time::Duration::from_secs(60 * 60);
const VECTOR_INDEX_MIN_ROWS: usize = 4_096;

#[derive(FromRow)]
struct RetiredGeneration {
    id: String,
    space_id: String,
    cleanup_started_at: Option<i64>,
}

pub fn start(runtime: KnowledgeRuntime) {
    tokio::spawn(async move {
        loop {
            let outcome = async {
                let pool = runtime.pool().await?;
                drain(&runtime, pool).await
            }
            .await;
            if let Err(error) = outcome {
                log::error!("Knowledge retired-generation cleanup remains pending: {error}");
            }
            tokio::select! {
                _ = tokio::time::sleep(CLEANUP_INTERVAL) => {},
                _ = PENDING.notified() => {},
            }
        }
    });
}

pub(super) fn notify_pending() {
    PENDING.notify_one();
}

pub async fn drain(runtime: &KnowledgeRuntime, pool: &SqlitePool) -> Result<(), String> {
    let index =
        KnowledgeVectorIndex::connect_cached(runtime.paths(), runtime.maintenance_gate()).await?;
    drain_with_connection(&index, pool, knovum_foundation::clock::unix_time_millis()?).await
}

pub(super) async fn drain_with_connection(
    index: &KnowledgeVectorIndex,
    pool: &SqlitePool,
    now: i64,
) -> Result<(), String> {
    // Serialize this owner's maintenance without holding the UI database across physical compaction.
    // Index publication rejects retired generations, and LanceDB owns concurrent dataset commits.
    let _cleanup = CLEANUP.lock().await;
    let retired = sqlx::query_as::<_, RetiredGeneration>(
        "SELECT g.id,g.space_id,g.cleanup_started_at FROM spaces_retrieval_generations g \
         WHERE g.status='retired' AND (g.cleanup_started_at IS NULL OR g.cleanup_started_at<=$1) \
         AND EXISTS(SELECT 1 FROM spaces_retrieval_generations a WHERE a.space_id=g.space_id AND a.status='active') \
         ORDER BY g.created_at,g.id",
    ).bind(now.saturating_sub(HISTORY_RETENTION_MS)).fetch_all(pool).await.map_err(db::sql_error)?;
    let table = index.open_knowledge_table_if_exists().await?;
    if retired.is_empty() {
        if let Some(table) = &table {
            maintain_active_table(table).await;
        }
        return Ok(());
    }
    for generation in &retired {
        if generation.cleanup_started_at.is_none() {
            if let Some(table) = &table {
                let _lance_guard = invalidation_outbox::acquire_lance_write_lock().await;
                let predicate = format!(
                    "space_id = '{}' AND generation_id = '{}'",
                    escape_sql_literal(&generation.space_id),
                    escape_sql_literal(&generation.id)
                );
                table
                    .delete_where(&predicate, "Failed to retire generation vectors")
                    .await?;
            }
            sqlx::query("DELETE FROM spaces_chunk_embeddings WHERE generation_id=$1")
                .bind(&generation.id)
                .execute(pool)
                .await
                .map_err(db::sql_error)?;
        }
    }
    if let Some(table) = &table {
        let _lance_guard = invalidation_outbox::acquire_lance_write_lock().await;
        // Materialize every deletion; keep the documented seven-day snapshot safety window.
        table
            .compact(CompactionMode::MaterializeAllDeletions)
            .await?;
        table.prune_history().await?;
        table.ensure_indices(VECTOR_INDEX_MIN_ROWS).await;
    }
    // Retention starts after physical compaction, including a long maintenance pass.
    let completed_at = knovum_foundation::clock::unix_time_millis()?.max(now);
    for generation in retired {
        if generation.cleanup_started_at.is_some() {
            sqlx::query(
                "DELETE FROM spaces_retrieval_generations WHERE id=$1 AND status='retired'",
            )
            .bind(&generation.id)
            .execute(pool)
            .await
            .map_err(db::sql_error)?;
            log::info!(
                "knowledge_index_cleanup generation={} event=completed",
                generation.id
            );
        } else {
            sqlx::query("UPDATE spaces_retrieval_generations SET cleanup_started_at=$1 WHERE id=$2 AND status='retired'")
                .bind(completed_at).bind(&generation.id).execute(pool).await.map_err(db::sql_error)?;
            log::info!(
                "knowledge_index_cleanup generation={} event=history_retention",
                generation.id
            );
        }
    }
    Ok(())
}

/// Periodically compacts incremental LanceDB writes, prunes expired history, and maintains
/// scalar/vector indices on the active table even when no generation has been retired.
async fn maintain_active_table(table: &KnowledgeVectorTable) {
    let _lance_guard = invalidation_outbox::acquire_lance_write_lock().await;
    if let Err(error) = table.compact(CompactionMode::Incremental).await {
        log::warn!("Incremental LanceDB compaction skipped: {error}");
    }
    if let Err(error) = table.prune_history().await {
        log::warn!("Incremental LanceDB prune skipped: {error}");
    }
    table.ensure_indices(VECTOR_INDEX_MIN_ROWS).await;
}
