use chrono::{Duration, Local, TimeZone};
use sqlx::{Row, SqlitePool};

use super::super::platform::SocialPlatformId;
use super::contracts::PublishMetricsDailyPoint;
use crate::spaces::db;

const DEFAULT_SERIES_DAYS: u32 = 30;
const MAX_SERIES_DAYS: u32 = 90;

pub(crate) async fn list_daily_series(
    pool: &SqlitePool,
    space_id: Option<&str>,
    days: Option<u32>,
    now_ms: i64,
) -> Result<Vec<PublishMetricsDailyPoint>, String> {
    let clamped = i64::from(
        days.unwrap_or(DEFAULT_SERIES_DAYS)
            .clamp(1, MAX_SERIES_DAYS),
    );
    let cutoff_day = Local
        .timestamp_millis_opt(now_ms)
        .single()
        .map(|dt| {
            (dt - Duration::days(clamped - 1))
                .format("%Y-%m-%d")
                .to_string()
        })
        .unwrap_or_else(|| "1970-01-01".to_owned());

    let rows = sqlx::query(
        "SELECT d.record_id, r.space_id, r.platform_id, d.day,
                d.views, d.likes, d.comments, d.favorites, d.shares
         FROM spaces_publish_metrics_daily d
         INNER JOIN spaces_publish_records r ON r.id = d.record_id
         WHERE ($1 IS NULL OR r.space_id = $1)
           AND d.day >= $2
         ORDER BY d.day ASC, d.record_id ASC
         LIMIT 4000",
    )
    .bind(space_id)
    .bind(&cutoff_day)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut points = Vec::with_capacity(rows.len());
    for row in rows {
        let platform_raw: String = row.try_get("platform_id").map_err(db::sql_error)?;
        let Ok(platform_id) = SocialPlatformId::parse(&platform_raw) else {
            continue;
        };
        points.push(PublishMetricsDailyPoint {
            record_id: row.try_get("record_id").map_err(db::sql_error)?,
            space_id: row.try_get("space_id").map_err(db::sql_error)?,
            platform_id,
            day: row.try_get("day").map_err(db::sql_error)?,
            views: row.try_get("views").unwrap_or(None),
            likes: row.try_get("likes").unwrap_or(None),
            comments: row.try_get("comments").unwrap_or(None),
            favorites: row.try_get("favorites").unwrap_or(None),
            shares: row.try_get("shares").unwrap_or(None),
        });
    }
    Ok(points)
}
