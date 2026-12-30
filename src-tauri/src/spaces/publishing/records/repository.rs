use std::collections::HashMap;

use sqlx::{Row, SqlitePool};

use super::super::contracts::{
    PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus, PublishFailureCategory,
    PublishFieldDiagnostic, PublishRecord,
};
use super::super::metrics::repository::load_latest_metrics_for_records;
use super::super::platform::SocialPlatformId;
use super::super::requests::{validate_external_url, ListPublishRecordsRequest};
use super::sources::{insert_record_sources, load_sources_for_records};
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
    let external_url = validate_external_url(record.external_url.as_deref())?;
    let payload_json = serde_json::to_string(&record.payload).map_err(db::json_error)?;
    let diagnostics_json = serde_json::to_string(&record.diagnostics).map_err(db::json_error)?;
    let mut tx = db::begin_write(pool).await?;
    sqlx::query(
        "INSERT INTO spaces_publish_records (
            id, space_id, platform_id, delivery_channel, status,
            failure_category, diagnostics_json, screenshot_path, content_hash, scheduled_at,
            title, payload_json, external_url, error_message, created_at, updated_at, published_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)",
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
    .bind(&payload_json)
    .bind(external_url.as_deref())
    .bind(&record.error_message)
    .bind(record.created_at)
    .bind(record.updated_at)
    .bind(record.published_at)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;

    insert_record_sources(&mut tx, &record.id, &record.sources).await?;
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
    let external_url = validate_external_url(external_url)?;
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
    .bind(external_url.as_deref())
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
    let external_url = validate_external_url(update.external_url)?;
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
    .bind(external_url.as_deref())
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

pub(crate) async fn find_record_report_context(
    pool: &SqlitePool,
    record_id: &str,
) -> Result<Option<(String, PublishDeliveryChannel, PublishDispatchStatus)>, String> {
    let row = sqlx::query(
        "SELECT space_id, delivery_channel, status FROM spaces_publish_records WHERE id = $1",
    )
    .bind(record_id)
    .fetch_optional(pool)
    .await
    .map_err(db::sql_error)?;
    let Some(row) = row else {
        return Ok(None);
    };
    let space_id: String = row.try_get("space_id").map_err(db::sql_error)?;
    let channel_raw: String = row.try_get("delivery_channel").map_err(db::sql_error)?;
    let status_raw: String = row.try_get("status").map_err(db::sql_error)?;
    Ok(Some((
        space_id,
        PublishDeliveryChannel::parse(&channel_raw)?,
        PublishDispatchStatus::parse(&status_raw)?,
    )))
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
        Some(row) => Ok(hydrate_rows(pool, vec![row]).await?.into_iter().next()),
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
    hydrate_rows(pool, rows).await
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

fn parse_row_field<T>(id: &str, field: &str, parsed: Result<T, String>) -> Option<T> {
    match parsed {
        Ok(value) => Some(value),
        Err(error) => {
            log::warn!("Skipping publish record {id} with invalid {field}: {error}");
            None
        }
    }
}

async fn hydrate_rows(
    pool: &SqlitePool,
    rows: Vec<sqlx::sqlite::SqliteRow>,
) -> Result<Vec<PublishRecord>, String> {
    let mut records = Vec::with_capacity(rows.len());
    let mut created_at_by_id = HashMap::with_capacity(rows.len());
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let platform_raw: String = row.try_get("platform_id").map_err(db::sql_error)?;
        let Some(platform_id) =
            parse_row_field(&id, "platform_id", SocialPlatformId::parse(&platform_raw))
        else {
            continue;
        };
        let channel_raw: String = row.try_get("delivery_channel").map_err(db::sql_error)?;
        let Some(delivery_channel) = parse_row_field(
            &id,
            "delivery_channel",
            PublishDeliveryChannel::parse(&channel_raw),
        ) else {
            continue;
        };
        let status_raw: String = row.try_get("status").map_err(db::sql_error)?;
        let Some(status) =
            parse_row_field(&id, "status", PublishDispatchStatus::parse(&status_raw))
        else {
            continue;
        };
        let created_at: i64 = row.try_get("created_at").map_err(db::sql_error)?;
        let payload_json: String = row.try_get("payload_json").map_err(db::sql_error)?;
        let diagnostics_raw: String = row
            .try_get("diagnostics_json")
            .unwrap_or_else(|_| "[]".to_owned());
        let diagnostics = serde_json::from_str::<Vec<PublishFieldDiagnostic>>(&diagnostics_raw)
            .unwrap_or_else(|error| {
                log::warn!("Could not decode diagnostics_json for publish record {id}: {error}");
                Vec::new()
            });
        let failure_raw: Option<String> = row.try_get("failure_category").unwrap_or(None);
        let failure_category = failure_raw.as_deref().and_then(|raw| {
            PublishFailureCategory::parse(raw)
                .map_err(|error| {
                    log::warn!("Ignoring invalid failure_category for publish record {id}: {error}")
                })
                .ok()
        });
        created_at_by_id.insert(id.clone(), created_at);
        records.push(PublishRecord {
            id,
            space_id: row.try_get("space_id").map_err(db::sql_error)?,
            space_title: row.try_get("space_title").unwrap_or(None),
            platform_id,
            delivery_channel,
            status,
            failure_category,
            diagnostics,
            screenshot_path: row.try_get("screenshot_path").unwrap_or(None),
            content_hash: row.try_get("content_hash").unwrap_or_default(),
            scheduled_at: row.try_get("scheduled_at").unwrap_or(None),
            payload: serde_json::from_str::<PublishDispatchPayload>(&payload_json)
                .map_err(db::json_error)?,
            external_url: row.try_get("external_url").map_err(db::sql_error)?,
            error_message: row.try_get("error_message").map_err(db::sql_error)?,
            sources: Vec::new(),
            latest_metrics: None,
            has_source_drift: false,
            created_at,
            updated_at: row.try_get("updated_at").map_err(db::sql_error)?,
            published_at: row.try_get("published_at").map_err(db::sql_error)?,
        });
    }
    if records.is_empty() {
        return Ok(records);
    }

    let record_ids: Vec<String> = records.iter().map(|r| r.id.clone()).collect();
    let mut sources_map = load_sources_for_records(pool, &record_ids, &created_at_by_id).await?;
    let mut metrics_map = load_latest_metrics_for_records(pool, &record_ids).await?;
    for record in &mut records {
        if let Some((sources, has_drift)) = sources_map.remove(&record.id) {
            record.sources = sources;
            record.has_source_drift = has_drift;
        }
        record.latest_metrics = metrics_map.remove(&record.id);
    }
    Ok(records)
}
