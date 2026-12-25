use sqlx::{Row, SqlitePool};

use super::{
    contracts::{
        PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus,
        PublishFailureCategory, PublishFieldDiagnostic, PublishRecord, PublishRecordSource,
    },
    metrics_repository::load_latest_metrics_for_record,
    platform::SocialPlatformId,
    requests::ListPublishRecordsRequest,
};
use crate::spaces::db;

const DEFAULT_HISTORY_LIMIT: u32 = 100;
const MAX_HISTORY_LIMIT: u32 = 300;

macro_rules! record_select_sql {
    ($tail:literal) => {
        concat!(
            "SELECT r.id, r.space_id, sp.title AS space_title, r.platform_id, \
             r.delivery_channel, r.status, r.failure_category, r.diagnostics_json, \
             r.screenshot_path, r.content_hash, r.scheduled_at, r.payload_json, \
             r.external_url, r.error_message, r.created_at, r.updated_at, r.published_at \
             FROM spaces_publish_records r LEFT JOIN spaces sp ON sp.id = r.space_id ",
            $tail
        )
    };
}

pub(crate) struct PublishReportUpdate<'a> {
    pub status: PublishDispatchStatus,
    pub failure_category: Option<PublishFailureCategory>,
    pub diagnostics: &'a [PublishFieldDiagnostic],
    pub screenshot_path: Option<&'a str>,
    pub external_url: Option<&'a str>,
    pub error_message: Option<&'a str>,
    pub now: i64,
}

pub(crate) async fn insert_record(pool: &SqlitePool, record: &PublishRecord) -> Result<(), String> {
    let payload_json = serde_json::to_string(&record.payload).map_err(db::json_error)?;
    let diagnostics_json = serde_json::to_string(&record.diagnostics).map_err(db::json_error)?;
    let mut tx = db::begin_write(pool).await?;
    sqlx::query(
        "INSERT INTO spaces_publish_records (
            id, space_id, platform_id, delivery_channel, status,
            failure_category, diagnostics_json, screenshot_path, content_hash, scheduled_at,
            title, digest, body_markdown, body_html, payload_json,
            external_url, error_message, created_at, updated_at, published_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)",
    )
    .bind(&record.id)
    .bind(&record.space_id)
    .bind(record.platform_id.as_str())
    .bind(record.delivery_channel.as_str())
    .bind(record.status.as_str())
    .bind(record.failure_category.map(PublishFailureCategory::as_str))
    .bind(&diagnostics_json)
    .bind(&record.screenshot_path)
    .bind(&record.content_hash)
    .bind(record.scheduled_at)
    .bind(&record.payload.title)
    .bind(record.payload.digest.as_deref().unwrap_or(""))
    .bind(&record.payload.body_markdown)
    .bind(&record.payload.body_html)
    .bind(&payload_json)
    .bind(&record.external_url)
    .bind(&record.error_message)
    .bind(record.created_at)
    .bind(record.updated_at)
    .bind(record.published_at)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;

    for source in &record.sources {
        let live_updated_at: Option<i64> = sqlx::query_scalar(
            "SELECT updated_at FROM spaces_nodes WHERE id = $1 AND deleted_at IS NULL",
        )
        .bind(&source.node_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db::sql_error)?;
        let snapshot_updated_at = source.source_updated_at.or(live_updated_at);
        sqlx::query(
            "INSERT INTO spaces_publish_record_sources (
                record_id, node_id, sort_order, source_kind, source_title,
                included_evidence, included_assets, included_citations, source_updated_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        )
        .bind(&record.id)
        .bind(&source.node_id)
        .bind(source.sort_order)
        .bind(&source.source_kind)
        .bind(&source.source_title)
        .bind(i64::from(source.included_evidence))
        .bind(i64::from(source.included_assets))
        .bind(i64::from(source.included_citations))
        .bind(snapshot_updated_at)
        .execute(&mut *tx)
        .await
        .map_err(db::sql_error)?;
    }

    tx.commit().await.map_err(db::sql_error)
}

pub(crate) async fn update_status(
    pool: &SqlitePool,
    space_id: &str,
    record_id: &str,
    status: PublishDispatchStatus,
    external_url: Option<&str>,
    error_message: Option<&str>,
    now: i64,
) -> Result<PublishRecord, String> {
    let published_at = (status == PublishDispatchStatus::Published).then_some(now);
    let result = sqlx::query(
        "UPDATE spaces_publish_records
         SET status = $1,
             external_url = COALESCE($2, external_url),
             error_message = $3,
             updated_at = $4,
             published_at = COALESCE($5, published_at)
         WHERE id = $6 AND space_id = $7",
    )
    .bind(status.as_str())
    .bind(external_url)
    .bind(error_message)
    .bind(now)
    .bind(published_at)
    .bind(record_id)
    .bind(space_id)
    .execute(pool)
    .await
    .map_err(db::sql_error)?;
    db::require_one(result, "Publish record not found")?;
    get_record(pool, space_id, record_id)
        .await?
        .ok_or_else(|| "Publish record not found".into())
}

pub(crate) async fn update_report(
    pool: &SqlitePool,
    space_id: &str,
    record_id: &str,
    update: PublishReportUpdate<'_>,
) -> Result<PublishRecord, String> {
    let published_at = (update.status == PublishDispatchStatus::Published).then_some(update.now);
    let diagnostics_json = if update.diagnostics.is_empty() {
        None
    } else {
        Some(serde_json::to_string(update.diagnostics).map_err(db::json_error)?)
    };
    let result = sqlx::query(
        "UPDATE spaces_publish_records
         SET status = $1,
             failure_category = COALESCE($2, failure_category),
             diagnostics_json = COALESCE($3, diagnostics_json),
             screenshot_path = COALESCE($4, screenshot_path),
             external_url = COALESCE($5, external_url),
             error_message = $6,
             updated_at = $7,
             published_at = COALESCE($8, published_at)
         WHERE id = $9 AND space_id = $10",
    )
    .bind(update.status.as_str())
    .bind(update.failure_category.map(PublishFailureCategory::as_str))
    .bind(diagnostics_json)
    .bind(update.screenshot_path)
    .bind(update.external_url)
    .bind(update.error_message)
    .bind(update.now)
    .bind(published_at)
    .bind(record_id)
    .bind(space_id)
    .execute(pool)
    .await
    .map_err(db::sql_error)?;
    db::require_one(result, "Publish record not found")?;
    get_record(pool, space_id, record_id)
        .await?
        .ok_or_else(|| "Publish record not found".into())
}

pub(crate) async fn get_record(
    pool: &SqlitePool,
    space_id: &str,
    record_id: &str,
) -> Result<Option<PublishRecord>, String> {
    let row = sqlx::query(record_select_sql!("WHERE r.id = $1 AND r.space_id = $2"))
        .bind(record_id)
        .bind(space_id)
        .fetch_optional(pool)
        .await
        .map_err(db::sql_error)?;
    match row {
        Some(row) => hydrate_row(pool, row).await,
        None => Ok(None),
    }
}

pub(crate) async fn list_records(
    pool: &SqlitePool,
    request: &ListPublishRecordsRequest,
) -> Result<Vec<PublishRecord>, String> {
    let limit = request
        .limit
        .unwrap_or(DEFAULT_HISTORY_LIMIT)
        .clamp(1, MAX_HISTORY_LIMIT) as i64;
    let platform_filter = request.platform_id.map(SocialPlatformId::as_str);
    let space_filter = request
        .space_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let rows = if let Some(node_id) = request.node_id.as_deref() {
        sqlx::query(record_select_sql!(
            "JOIN spaces_publish_record_sources s ON s.record_id = r.id \
             WHERE ($1 IS NULL OR r.space_id = $1) AND s.node_id = $2 \
               AND ($3 IS NULL OR r.platform_id = $3) ORDER BY r.created_at DESC LIMIT $4"
        ))
        .bind(space_filter)
        .bind(node_id)
        .bind(platform_filter)
        .bind(limit)
        .fetch_all(pool)
        .await
        .map_err(db::sql_error)?
    } else {
        sqlx::query(record_select_sql!(
            "WHERE ($1 IS NULL OR r.space_id = $1) \
               AND ($2 IS NULL OR r.platform_id = $2) ORDER BY r.created_at DESC LIMIT $3"
        ))
        .bind(space_filter)
        .bind(platform_filter)
        .bind(limit)
        .fetch_all(pool)
        .await
        .map_err(db::sql_error)?
    };

    let mut records = Vec::with_capacity(rows.len());
    for row in rows {
        if let Some(record) = hydrate_row(pool, row).await? {
            records.push(record);
        }
    }
    Ok(records)
}

pub(crate) async fn delete_record(
    pool: &SqlitePool,
    space_id: &str,
    record_id: &str,
) -> Result<(), String> {
    let result = sqlx::query("DELETE FROM spaces_publish_records WHERE id = $1 AND space_id = $2")
        .bind(record_id)
        .bind(space_id)
        .execute(pool)
        .await
        .map_err(db::sql_error)?;
    db::require_one(result, "Publish record not found")
}

async fn hydrate_row(
    pool: &SqlitePool,
    row: sqlx::sqlite::SqliteRow,
) -> Result<Option<PublishRecord>, String> {
    let id: String = row.try_get("id").map_err(db::sql_error)?;
    let space_id: String = row.try_get("space_id").map_err(db::sql_error)?;
    let platform_raw: String = row.try_get("platform_id").map_err(db::sql_error)?;
    let Ok(platform_id) = SocialPlatformId::parse(&platform_raw) else {
        return Ok(None);
    };
    let channel_raw: String = row.try_get("delivery_channel").map_err(db::sql_error)?;
    let Ok(delivery_channel) = PublishDeliveryChannel::parse(&channel_raw) else {
        return Ok(None);
    };
    let status_raw: String = row.try_get("status").map_err(db::sql_error)?;
    let Ok(status) = PublishDispatchStatus::parse(&status_raw) else {
        return Ok(None);
    };
    let payload_json: String = row.try_get("payload_json").map_err(db::sql_error)?;
    let diagnostics_raw: String = row
        .try_get("diagnostics_json")
        .unwrap_or_else(|_| "[]".to_owned());
    let diagnostics =
        serde_json::from_str::<Vec<PublishFieldDiagnostic>>(&diagnostics_raw).unwrap_or_default();
    let failure_raw: Option<String> = row.try_get("failure_category").unwrap_or(None);

    let created_at: i64 = row.try_get("created_at").map_err(db::sql_error)?;
    let space_title: Option<String> = row.try_get("space_title").unwrap_or(None);

    let source_rows = sqlx::query(
        "SELECT s.node_id, s.sort_order, s.source_kind, s.source_title,
                s.included_evidence, s.included_assets, s.included_citations,
                s.source_updated_at, n.updated_at AS live_node_updated_at
         FROM spaces_publish_record_sources s
         LEFT JOIN spaces_nodes n ON n.id = s.node_id AND n.deleted_at IS NULL
         WHERE s.record_id = $1
         ORDER BY s.sort_order ASC",
    )
    .bind(&id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut sources = Vec::with_capacity(source_rows.len());
    let mut record_has_drift = false;
    for srow in source_rows {
        let source_updated_at: Option<i64> = srow.try_get("source_updated_at").unwrap_or(None);
        let live_updated_at: Option<i64> = srow.try_get("live_node_updated_at").unwrap_or(None);
        let baseline = source_updated_at.unwrap_or(created_at);
        let has_source_drift = live_updated_at.is_some_and(|live| live > baseline);
        if has_source_drift {
            record_has_drift = true;
        }
        sources.push(PublishRecordSource {
            node_id: srow.try_get("node_id").map_err(db::sql_error)?,
            sort_order: srow.try_get("sort_order").map_err(db::sql_error)?,
            source_kind: srow.try_get("source_kind").map_err(db::sql_error)?,
            source_title: srow.try_get("source_title").map_err(db::sql_error)?,
            included_evidence: srow.try_get::<i64, _>("included_evidence").unwrap_or(0) != 0,
            included_assets: srow.try_get::<i64, _>("included_assets").unwrap_or(0) != 0,
            included_citations: srow.try_get::<i64, _>("included_citations").unwrap_or(0) != 0,
            source_updated_at,
            has_source_drift,
        });
    }

    let latest_metrics = load_latest_metrics_for_record(pool, &id).await?;

    Ok(Some(PublishRecord {
        id,
        space_id,
        space_title,
        platform_id,
        delivery_channel,
        status,
        failure_category: failure_raw
            .as_deref()
            .and_then(PublishFailureCategory::parse),
        diagnostics,
        screenshot_path: row.try_get("screenshot_path").unwrap_or(None),
        content_hash: row.try_get("content_hash").unwrap_or_default(),
        scheduled_at: row.try_get("scheduled_at").unwrap_or(None),
        payload: serde_json::from_str::<PublishDispatchPayload>(&payload_json)
            .map_err(db::json_error)?,
        external_url: row.try_get("external_url").map_err(db::sql_error)?,
        error_message: row.try_get("error_message").map_err(db::sql_error)?,
        sources,
        latest_metrics,
        has_source_drift: record_has_drift,
        created_at,
        updated_at: row.try_get("updated_at").map_err(db::sql_error)?,
        published_at: row.try_get("published_at").map_err(db::sql_error)?,
    }))
}
