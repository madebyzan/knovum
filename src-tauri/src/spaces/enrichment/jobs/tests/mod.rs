mod boundary;
use super::job::EnrichmentJobType;
use serde_json::json;

#[test]
fn job_type_maps_to_snake_case_strings() {
    assert_eq!(EnrichmentJobType::AnalyzeVisual.as_str(), "analyze_visual");
    assert_eq!(
        EnrichmentJobType::TranscribeMedia.as_str(),
        "transcribe_media"
    );
}

#[test]
fn preview_failure_does_not_block_independent_enrichment_jobs() {
    let data = json!({"sourceRevision": "revision-1", "processingState": "failed"});

    assert_eq!(super::revision::source_revision(&data), Some("revision-1"));
}

#[test]
fn unfinished_asset_copy_does_not_schedule_enrichment_jobs() {
    let data = json!({"sourceRevision": "revision-1", "processingState": "processing"});

    assert_eq!(super::revision::source_revision(&data), None);
}

#[test]
fn normalize_job_ids_trims_skips_empty_and_deduplicates() {
    let normalized = super::normalize_job_ids(vec![
        " job-1 ".to_owned(),
        "".to_owned(),
        "   ".to_owned(),
        "job-2".to_owned(),
        "job-1".to_owned(),
    ]);
    assert_eq!(normalized, vec!["job-1".to_owned(), "job-2".to_owned()]);
}

#[tokio::test]
async fn set_status_batch_cancels_chunked_jobs_in_one_transaction() {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("sqlite memory pool");
    crate::spaces::db::migrate(&pool)
        .await
        .expect("migrate spaces db");
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('space-1','space','Space',1,1)",
    )
    .execute(&pool)
    .await
    .expect("insert space");

    let total = 450usize;
    let mut ids = Vec::with_capacity(total);
    let node_data = json!({"kind": "image"}).to_string();
    for index in 0..total {
        let id = format!("job-{index}");
        let node_id = format!("node-{index}");
        sqlx::query(
            "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
             VALUES($1,'space-1','image',0,0,$2,1,1)",
        )
        .bind(&node_id)
        .bind(&node_data)
        .execute(&pool)
        .await
        .expect("insert node");
        sqlx::query(
            "INSERT INTO spaces_enrichment_jobs \
             (id, space_id, node_id, job_type, status, source_revision, attempts, created_at, updated_at) \
             VALUES ($1, 'space-1', $2, 'analyze_visual', 'failed', 'rev-1', 1, 1, 1)",
        )
        .bind(&id)
        .bind(&node_id)
        .execute(&pool)
        .await
        .expect("insert job");
        ids.push(id);
    }

    let updated = super::persistence::set_status_batch(
        &pool,
        &ids,
        super::job::FROM_CANCELLABLE,
        super::job::STATUS_CANCELLED,
        None,
        42,
    )
    .await
    .expect("batch cancel");
    assert_eq!(updated, total);

    let remaining_failed: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_enrichment_jobs WHERE status = 'failed'",
    )
    .fetch_one(&pool)
    .await
    .expect("count failed");
    assert_eq!(remaining_failed, 0);
}
