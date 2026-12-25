use sqlx::{Row, SqlitePool};

use super::{
    contracts::{
        PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus, PublishRecord,
        PublishRecordSource, SocialPlatformId,
    },
    requests::ListPublishRecordsRequest,
};
use crate::spaces::db;

const DEFAULT_HISTORY_LIMIT: u32 = 100;
const MAX_HISTORY_LIMIT: u32 = 300;

pub(crate) async fn insert_record(pool: &SqlitePool, record: &PublishRecord) -> Result<(), String> {
    let payload_json = serde_json::to_string(&record.payload).map_err(db::json_error)?;
    let mut tx = db::begin_write(pool).await?;
    sqlx::query(
        "INSERT INTO spaces_publish_records (
            id, space_id, platform_id, delivery_channel, status,
            title, digest, body_markdown, body_html, payload_json,
            external_url, error_message, created_at, updated_at, published_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)",
    )
    .bind(&record.id)
    .bind(&record.space_id)
    .bind(record.platform_id.as_str())
    .bind(record.delivery_channel.as_str())
    .bind(record.status.as_str())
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
        sqlx::query(
            "INSERT INTO spaces_publish_record_sources (
                record_id, node_id, sort_order, source_kind, source_title,
                included_evidence, included_assets, included_citations
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        )
        .bind(&record.id)
        .bind(&source.node_id)
        .bind(source.sort_order)
        .bind(&source.source_kind)
        .bind(&source.source_title)
        .bind(i64::from(source.included_evidence))
        .bind(i64::from(source.included_assets))
        .bind(i64::from(source.included_citations))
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
    let published_at = if status == PublishDispatchStatus::Published {
        Some(now)
    } else {
        None
    };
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

pub(crate) async fn get_record(
    pool: &SqlitePool,
    space_id: &str,
    record_id: &str,
) -> Result<Option<PublishRecord>, String> {
    let row = sqlx::query(
        "SELECT id, space_id, platform_id, delivery_channel, status, payload_json,
                external_url, error_message, created_at, updated_at, published_at
         FROM spaces_publish_records
         WHERE id = $1 AND space_id = $2",
    )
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

    let rows = if let Some(node_id) = request.node_id.as_deref() {
        sqlx::query(
            "SELECT r.id, r.space_id, r.platform_id, r.delivery_channel, r.status, r.payload_json,
                    r.external_url, r.error_message, r.created_at, r.updated_at, r.published_at
             FROM spaces_publish_records r
             JOIN spaces_publish_record_sources s ON s.record_id = r.id
             WHERE r.space_id = $1
               AND s.node_id = $2
               AND ($3 IS NULL OR r.platform_id = $3)
             ORDER BY r.created_at DESC
             LIMIT $4",
        )
        .bind(&request.space_id)
        .bind(node_id)
        .bind(platform_filter)
        .bind(limit)
        .fetch_all(pool)
        .await
        .map_err(db::sql_error)?
    } else {
        sqlx::query(
            "SELECT id, space_id, platform_id, delivery_channel, status, payload_json,
                    external_url, error_message, created_at, updated_at, published_at
             FROM spaces_publish_records
             WHERE space_id = $1
               AND ($2 IS NULL OR platform_id = $2)
             ORDER BY created_at DESC
             LIMIT $3",
        )
        .bind(&request.space_id)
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
    // Skip historical rows from retired platforms (e.g. weibo, medium) so they never block history queries.
    let Ok(platform_id) = SocialPlatformId::parse(&platform_raw) else {
        return Ok(None);
    };
    let channel_raw: String = row.try_get("delivery_channel").map_err(db::sql_error)?;
    let status_raw: String = row.try_get("status").map_err(db::sql_error)?;
    let payload_json: String = row.try_get("payload_json").map_err(db::sql_error)?;

    let source_rows = sqlx::query(
        "SELECT node_id, sort_order, source_kind, source_title,
                included_evidence, included_assets, included_citations
         FROM spaces_publish_record_sources
         WHERE record_id = $1
         ORDER BY sort_order ASC",
    )
    .bind(&id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut sources = Vec::with_capacity(source_rows.len());
    for srow in source_rows {
        sources.push(PublishRecordSource {
            node_id: srow.try_get("node_id").map_err(db::sql_error)?,
            sort_order: srow.try_get("sort_order").map_err(db::sql_error)?,
            source_kind: srow.try_get("source_kind").map_err(db::sql_error)?,
            source_title: srow.try_get("source_title").map_err(db::sql_error)?,
            included_evidence: srow.try_get::<i64, _>("included_evidence").unwrap_or(0) != 0,
            included_assets: srow.try_get::<i64, _>("included_assets").unwrap_or(0) != 0,
            included_citations: srow.try_get::<i64, _>("included_citations").unwrap_or(0) != 0,
        });
    }

    Ok(Some(PublishRecord {
        id,
        space_id,
        platform_id,
        delivery_channel: PublishDeliveryChannel::parse(&channel_raw)?,
        status: PublishDispatchStatus::parse(&status_raw)?,
        payload: serde_json::from_str::<PublishDispatchPayload>(&payload_json)
            .map_err(db::json_error)?,
        external_url: row.try_get("external_url").map_err(db::sql_error)?,
        error_message: row.try_get("error_message").map_err(db::sql_error)?,
        sources,
        created_at: row.try_get("created_at").map_err(db::sql_error)?,
        updated_at: row.try_get("updated_at").map_err(db::sql_error)?,
        published_at: row.try_get("published_at").map_err(db::sql_error)?,
    }))
}
