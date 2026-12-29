use std::collections::{HashMap, HashSet};

use chrono::{Local, TimeZone};
use sqlx::{Row, SqlitePool};

use super::{
    contracts::{PublishDeliveryChannel, PublishDispatchStatus},
    metrics_contracts::{
        ChangedPublishRecord, CollectedRecordMetricsItem, MetricsPersistOutcome, MetricsSyncTarget,
        PublishMetricsSnapshot,
    },
    platform::SocialPlatformId,
};
use crate::spaces::db;

fn local_day_key(now_ms: i64) -> String {
    Local
        .timestamp_millis_opt(now_ms)
        .single()
        .map(|dt| dt.format("%Y-%m-%d").to_string())
        .unwrap_or_else(|| "1970-01-01".to_owned())
}

fn row_to_sync_target(row: &sqlx::sqlite::SqliteRow) -> Result<Option<MetricsSyncTarget>, String> {
    let platform_raw: String = row.try_get("platform_id").map_err(db::sql_error)?;
    let Ok(platform_id) = SocialPlatformId::parse(&platform_raw) else {
        return Ok(None);
    };
    let status_raw: String = row.try_get("status").map_err(db::sql_error)?;
    let Ok(status) = PublishDispatchStatus::parse(&status_raw) else {
        return Ok(None);
    };
    Ok(Some(MetricsSyncTarget {
        record_id: row.try_get("id").map_err(db::sql_error)?,
        space_id: row.try_get("space_id").map_err(db::sql_error)?,
        platform_id,
        title: row.try_get("title").unwrap_or_default(),
        external_url: row.try_get("external_url").unwrap_or(None),
        status: status.as_str().to_owned(),
        created_at: row.try_get("created_at").map_err(db::sql_error)?,
        scheduled_at: row.try_get("scheduled_at").unwrap_or(None),
    }))
}

pub(crate) async fn select_sync_targets(
    pool: &SqlitePool,
    space_id: Option<&str>,
    record_ids: Option<&[String]>,
) -> Result<Vec<MetricsSyncTarget>, String> {
    let rows = sqlx::query(
        "SELECT id, space_id, platform_id, title, external_url, status, created_at, scheduled_at
         FROM spaces_publish_records
         WHERE ($1 IS NULL OR space_id = $1)
           AND status IN ('published', 'scheduled', 'ready_to_publish', 'partial_filled')
         ORDER BY created_at DESC
         LIMIT 120",
    )
    .bind(space_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let filter: Option<HashSet<&str>> =
        record_ids.map(|ids| ids.iter().map(String::as_str).collect());
    let mut targets = Vec::with_capacity(rows.len());
    for row in rows {
        let Some(target) = row_to_sync_target(&row)? else {
            continue;
        };
        if filter
            .as_ref()
            .is_some_and(|allowed| !allowed.contains(target.record_id.as_str()))
        {
            continue;
        }
        targets.push(target);
    }
    Ok(targets)
}

pub(crate) async fn select_awaiting_targets(
    pool: &SqlitePool,
    since_ms: i64,
    now_ms: i64,
) -> Result<Vec<(PublishDeliveryChannel, MetricsSyncTarget)>, String> {
    let rows = sqlx::query(
        "SELECT id, space_id, platform_id, delivery_channel, title, external_url, status, created_at, scheduled_at
         FROM spaces_publish_records
         WHERE (
             updated_at >= $1
             AND (
               status IN ('ready_to_publish', 'partial_filled')
               OR (status = 'published' AND (external_url IS NULL OR trim(external_url) = ''))
             )
           )
           OR (
             status = 'scheduled'
             AND scheduled_at IS NOT NULL
             AND scheduled_at BETWEEN $1 AND $2
           )
         ORDER BY COALESCE(scheduled_at, updated_at) DESC
         LIMIT 40",
    )
    .bind(since_ms)
    .bind(now_ms)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut targets = Vec::with_capacity(rows.len());
    for row in rows {
        let channel_raw: String = row.try_get("delivery_channel").map_err(db::sql_error)?;
        let Ok(channel) = PublishDeliveryChannel::parse(&channel_raw) else {
            continue;
        };
        let Some(target) = row_to_sync_target(&row)? else {
            continue;
        };
        targets.push((channel, target));
    }
    Ok(targets)
}

pub(crate) async fn next_scheduled_awaiting_at(
    pool: &SqlitePool,
    now_ms: i64,
) -> Result<Option<i64>, String> {
    sqlx::query_scalar(
        "SELECT MIN(scheduled_at)
         FROM spaces_publish_records
         WHERE status = 'scheduled'
           AND scheduled_at IS NOT NULL
           AND scheduled_at > $1",
    )
    .bind(now_ms)
    .fetch_one(pool)
    .await
    .map_err(db::sql_error)
}

pub(crate) async fn persist_collected_metrics(
    pool: &SqlitePool,
    items: &[CollectedRecordMetricsItem],
    now: i64,
) -> Result<MetricsPersistOutcome, String> {
    if items.is_empty() {
        return Ok(MetricsPersistOutcome {
            updated_records: 0,
            backfilled_urls: 0,
            changed_records: Vec::new(),
        });
    }
    let day = local_day_key(now);
    let mut tx = db::begin_write(pool).await?;
    let mut updated_records = 0u32;
    let mut backfilled_urls = 0u32;
    let mut changed_records = Vec::new();

    for item in items {
        let existing = sqlx::query(
            "SELECT space_id, platform_id, delivery_channel, status, external_url, scheduled_at, published_at
             FROM spaces_publish_records WHERE id = $1",
        )
        .bind(&item.record_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db::sql_error)?;
        let Some(row) = existing else {
            continue;
        };
        let space_id: String = row.try_get("space_id").map_err(db::sql_error)?;
        let platform_raw: String = row.try_get("platform_id").map_err(db::sql_error)?;
        let channel_raw: String = row.try_get("delivery_channel").map_err(db::sql_error)?;
        let prev_status_raw: String = row.try_get("status").map_err(db::sql_error)?;
        let Ok(prev_status) = PublishDispatchStatus::parse(&prev_status_raw) else {
            continue;
        };
        let prev_url: Option<String> = row.try_get("external_url").unwrap_or(None);
        let scheduled_at: Option<i64> = row.try_get("scheduled_at").unwrap_or(None);
        let prev_published_at: Option<i64> = row.try_get("published_at").unwrap_or(None);

        let clean_url = item
            .external_url
            .as_deref()
            .map(str::trim)
            .filter(|u| !u.is_empty());
        let has_any_metric = item.views.is_some()
            || item.likes.is_some()
            || item.comments.is_some()
            || item.favorites.is_some()
            || item.shares.is_some();
        if clean_url.is_none() && !has_any_metric {
            continue;
        }

        let mut wrote_any = false;
        if let Some(url) = clean_url {
            let url_changed = prev_url.as_deref() != Some(url);
            let promote_to_published = match prev_status {
                PublishDispatchStatus::ReadyToPublish | PublishDispatchStatus::PartialFilled => {
                    true
                }
                PublishDispatchStatus::Scheduled => {
                    scheduled_at.is_none_or(|ts| now >= ts) || item.views.is_some()
                }
                _ => false,
            };
            let next_status = if promote_to_published {
                PublishDispatchStatus::Published
            } else {
                prev_status
            };
            let status_changed = next_status != prev_status;
            let fill_published_at =
                next_status == PublishDispatchStatus::Published && prev_published_at.is_none();
            if url_changed || status_changed || fill_published_at {
                if url_changed {
                    backfilled_urls += 1;
                }
                let next_published_at = prev_published_at.or_else(|| {
                    (next_status == PublishDispatchStatus::Published)
                        .then(|| item.published_at.unwrap_or(now))
                });
                sqlx::query(
                    "UPDATE spaces_publish_records
                     SET external_url = $1, status = $2,
                         published_at = COALESCE(published_at, $3), updated_at = $4
                     WHERE id = $5",
                )
                .bind(url)
                .bind(next_status.as_str())
                .bind(next_published_at)
                .bind(now)
                .bind(&item.record_id)
                .execute(&mut *tx)
                .await
                .map_err(db::sql_error)?;
                wrote_any = true;
                if url_changed || status_changed {
                    if let (Ok(platform_id), Ok(delivery_channel)) = (
                        SocialPlatformId::parse(&platform_raw),
                        PublishDeliveryChannel::parse(&channel_raw),
                    ) {
                        changed_records.push(ChangedPublishRecord {
                            record_id: item.record_id.clone(),
                            space_id,
                            platform_id,
                            delivery_channel,
                            status: next_status,
                            external_url: Some(url.to_owned()),
                            updated_at: now,
                        });
                    }
                }
            }
        }

        if has_any_metric {
            let extra_json = if item.extra.is_null() {
                "{}".to_owned()
            } else {
                serde_json::to_string(&item.extra).unwrap_or_else(|_| "{}".to_owned())
            };
            sqlx::query(
                "INSERT INTO spaces_publish_metrics_daily (
                    record_id, day, views, likes, comments, favorites, shares, extra_json, collected_at
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                 ON CONFLICT(record_id, day) DO UPDATE SET
                    views = COALESCE(excluded.views, spaces_publish_metrics_daily.views),
                    likes = COALESCE(excluded.likes, spaces_publish_metrics_daily.likes),
                    comments = COALESCE(excluded.comments, spaces_publish_metrics_daily.comments),
                    favorites = COALESCE(excluded.favorites, spaces_publish_metrics_daily.favorites),
                    shares = COALESCE(excluded.shares, spaces_publish_metrics_daily.shares),
                    extra_json = excluded.extra_json,
                    collected_at = excluded.collected_at",
            )
            .bind(&item.record_id)
            .bind(&day)
            .bind(item.views)
            .bind(item.likes)
            .bind(item.comments)
            .bind(item.favorites)
            .bind(item.shares)
            .bind(&extra_json)
            .bind(now)
            .execute(&mut *tx)
            .await
            .map_err(db::sql_error)?;
            wrote_any = true;
        }

        if wrote_any {
            updated_records += 1;
        }
    }

    tx.commit().await.map_err(db::sql_error)?;
    Ok(MetricsPersistOutcome {
        updated_records,
        backfilled_urls,
        changed_records,
    })
}

pub(crate) async fn load_latest_metrics_for_records(
    pool: &SqlitePool,
    record_ids: &[String],
) -> Result<HashMap<String, PublishMetricsSnapshot>, String> {
    if record_ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows = sqlx::query(
        "SELECT record_id, views, likes, comments, favorites, shares, collected_at, rn
         FROM (
             SELECT record_id, views, likes, comments, favorites, shares, collected_at,
                    ROW_NUMBER() OVER (PARTITION BY record_id ORDER BY day DESC) AS rn
             FROM spaces_publish_metrics_daily
             WHERE record_id IN (SELECT value FROM json_each($1))
         )
         WHERE rn <= 2
         ORDER BY record_id ASC, rn ASC",
    )
    .bind(sqlx::types::Json(record_ids))
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut snapshots: HashMap<String, PublishMetricsSnapshot> = HashMap::new();
    for row in rows {
        let record_id: String = row.try_get("record_id").map_err(db::sql_error)?;
        let rn: i64 = row.try_get("rn").map_err(db::sql_error)?;
        let views: Option<i64> = row.try_get("views").unwrap_or(None);
        let likes: Option<i64> = row.try_get("likes").unwrap_or(None);
        if rn == 1 {
            snapshots.insert(
                record_id,
                PublishMetricsSnapshot {
                    views,
                    likes,
                    comments: row.try_get("comments").unwrap_or(None),
                    favorites: row.try_get("favorites").unwrap_or(None),
                    shares: row.try_get("shares").unwrap_or(None),
                    views_delta: None,
                    likes_delta: None,
                    collected_at: row.try_get("collected_at").map_err(db::sql_error)?,
                },
            );
        } else if let Some(snapshot) = snapshots.get_mut(&record_id) {
            snapshot.views_delta = snapshot.views.zip(views).map(|(cur, old)| cur - old);
            snapshot.likes_delta = snapshot.likes.zip(likes).map(|(cur, old)| cur - old);
        }
    }
    Ok(snapshots)
}
