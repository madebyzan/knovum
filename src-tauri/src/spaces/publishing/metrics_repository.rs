use std::collections::HashSet;

use chrono::{Local, TimeZone};
use serde::{Deserialize, Serialize};
use sqlx::{Row, SqlitePool};

use super::{
    contracts::PublishDispatchStatus, metrics_contracts::PublishMetricsSnapshot,
    platform::SocialPlatformId,
};
use crate::spaces::db;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MetricsSyncTarget {
    pub record_id: String,
    pub space_id: String,
    pub platform_id: SocialPlatformId,
    pub title: String,
    pub external_url: Option<String>,
    pub status: PublishDispatchStatus,
    pub created_at: i64,
    pub scheduled_at: Option<i64>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CollectedRecordMetricsItem {
    pub record_id: String,
    #[serde(default)]
    pub external_url: Option<String>,
    #[serde(default)]
    pub published_at: Option<i64>,
    #[serde(default)]
    pub views: Option<i64>,
    #[serde(default)]
    pub likes: Option<i64>,
    #[serde(default)]
    pub comments: Option<i64>,
    #[serde(default)]
    pub favorites: Option<i64>,
    #[serde(default)]
    pub shares: Option<i64>,
    #[serde(default)]
    pub extra: serde_json::Value,
}

pub(crate) struct MetricsPersistOutcome {
    pub updated_records: u32,
    pub backfilled_urls: u32,
}

fn local_day_key(now_ms: i64) -> String {
    Local
        .timestamp_millis_opt(now_ms)
        .single()
        .map(|dt| dt.format("%Y-%m-%d").to_string())
        .unwrap_or_else(|| "1970-01-01".to_owned())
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
        let record_id: String = row.try_get("id").map_err(db::sql_error)?;
        if let Some(allowed) = &filter {
            if !allowed.contains(record_id.as_str()) {
                continue;
            }
        }
        let platform_raw: String = row.try_get("platform_id").map_err(db::sql_error)?;
        let Ok(platform_id) = SocialPlatformId::parse(&platform_raw) else {
            continue;
        };
        let status_raw: String = row.try_get("status").map_err(db::sql_error)?;
        let Ok(status) = PublishDispatchStatus::parse(&status_raw) else {
            continue;
        };
        targets.push(MetricsSyncTarget {
            record_id,
            space_id: row.try_get("space_id").map_err(db::sql_error)?,
            platform_id,
            title: row.try_get("title").unwrap_or_default(),
            external_url: row.try_get("external_url").unwrap_or(None),
            status,
            created_at: row.try_get("created_at").map_err(db::sql_error)?,
            scheduled_at: row.try_get("scheduled_at").unwrap_or(None),
        });
    }
    Ok(targets)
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
        });
    }
    let day = local_day_key(now);
    let mut tx = db::begin_write(pool).await?;
    let mut updated_records = 0u32;
    let mut backfilled_urls = 0u32;

    for item in items {
        let existing = sqlx::query(
            "SELECT status, external_url, scheduled_at FROM spaces_publish_records WHERE id = $1",
        )
        .bind(&item.record_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db::sql_error)?;
        let Some(row) = existing else {
            continue;
        };
        let prev_status: String = row.try_get("status").map_err(db::sql_error)?;
        let prev_url: Option<String> = row.try_get("external_url").unwrap_or(None);
        let scheduled_at: Option<i64> = row.try_get("scheduled_at").unwrap_or(None);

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

        if let Some(url) = clean_url {
            if prev_url.as_deref() != Some(url) {
                backfilled_urls += 1;
            }
            let promote_to_published = match prev_status.as_str() {
                "ready_to_publish" | "partial_filled" => true,
                "scheduled" => scheduled_at.is_none_or(|ts| now >= ts) || item.views.is_some(),
                _ => false,
            };
            let next_status = if promote_to_published {
                PublishDispatchStatus::Published.as_str()
            } else {
                prev_status.as_str()
            };
            let pub_at = if next_status == PublishDispatchStatus::Published.as_str() {
                Some(item.published_at.unwrap_or(now))
            } else {
                None
            };
            sqlx::query(
                "UPDATE spaces_publish_records
                 SET external_url = $1,
                     status = $2,
                     published_at = COALESCE(published_at, $3),
                     updated_at = $4
                 WHERE id = $5",
            )
            .bind(url)
            .bind(next_status)
            .bind(pub_at)
            .bind(now)
            .bind(&item.record_id)
            .execute(&mut *tx)
            .await
            .map_err(db::sql_error)?;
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

            sqlx::query(
                "INSERT INTO spaces_publish_metrics_samples (
                    record_id, views, likes, comments, favorites, shares, collected_at
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7)",
            )
            .bind(&item.record_id)
            .bind(item.views)
            .bind(item.likes)
            .bind(item.comments)
            .bind(item.favorites)
            .bind(item.shares)
            .bind(now)
            .execute(&mut *tx)
            .await
            .map_err(db::sql_error)?;
        }

        updated_records += 1;
    }

    tx.commit().await.map_err(db::sql_error)?;
    Ok(MetricsPersistOutcome {
        updated_records,
        backfilled_urls,
    })
}

pub(crate) async fn load_latest_metrics_for_record(
    pool: &SqlitePool,
    record_id: &str,
) -> Result<Option<PublishMetricsSnapshot>, String> {
    let rows = sqlx::query(
        "SELECT views, likes, comments, favorites, shares, collected_at
         FROM spaces_publish_metrics_daily
         WHERE record_id = $1
         ORDER BY day DESC
         LIMIT 2",
    )
    .bind(record_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let Some(latest) = rows.first() else {
        return Ok(None);
    };
    let views: Option<i64> = latest.try_get("views").unwrap_or(None);
    let likes: Option<i64> = latest.try_get("likes").unwrap_or(None);
    let comments: Option<i64> = latest.try_get("comments").unwrap_or(None);
    let favorites: Option<i64> = latest.try_get("favorites").unwrap_or(None);
    let shares: Option<i64> = latest.try_get("shares").unwrap_or(None);
    let collected_at: i64 = latest.try_get("collected_at").map_err(db::sql_error)?;

    let (views_delta, likes_delta) = if let Some(prev) = rows.get(1) {
        let prev_views: Option<i64> = prev.try_get("views").unwrap_or(None);
        let prev_likes: Option<i64> = prev.try_get("likes").unwrap_or(None);
        (
            views.zip(prev_views).map(|(cur, old)| cur - old),
            likes.zip(prev_likes).map(|(cur, old)| cur - old),
        )
    } else {
        (None, None)
    };

    Ok(Some(PublishMetricsSnapshot {
        views,
        likes,
        comments,
        favorites,
        shares,
        views_delta,
        likes_delta,
        collected_at,
    }))
}
