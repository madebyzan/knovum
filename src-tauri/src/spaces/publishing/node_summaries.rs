use std::collections::{HashMap, HashSet};

use sqlx::{Row, SqlitePool};

use super::{
    contracts::PublishDispatchStatus, metrics_contracts::NodePublishSummary,
    platform::SocialPlatformId,
};
use crate::spaces::db;

struct SummaryAccumulator {
    published_count: u32,
    scheduled_count: u32,
    total_count: u32,
    total_views: i64,
    total_engagement: i64,
    has_source_drift: bool,
    platforms: Vec<SocialPlatformId>,
    seen_platforms: HashSet<SocialPlatformId>,
    latest_activity_at: i64,
}

impl Default for SummaryAccumulator {
    fn default() -> Self {
        Self {
            published_count: 0,
            scheduled_count: 0,
            total_count: 0,
            total_views: 0,
            total_engagement: 0,
            has_source_drift: false,
            platforms: Vec::new(),
            seen_platforms: HashSet::new(),
            latest_activity_at: 0,
        }
    }
}

pub(crate) async fn list_space_node_summaries(
    pool: &SqlitePool,
    space_id: &str,
) -> Result<Vec<NodePublishSummary>, String> {
    let rows = sqlx::query(
        "SELECT s.node_id, r.platform_id, r.status, r.created_at, r.updated_at,
                s.source_updated_at, n.updated_at AS live_node_updated_at,
                m.views, m.likes, m.comments, m.favorites, m.shares
         FROM spaces_publish_record_sources s
         JOIN spaces_publish_records r ON r.id = s.record_id
         LEFT JOIN spaces_nodes n ON n.id = s.node_id AND n.deleted_at IS NULL
         LEFT JOIN spaces_publish_metrics_daily m
           ON m.record_id = r.id
          AND m.day = (
              SELECT MAX(d.day) FROM spaces_publish_metrics_daily d WHERE d.record_id = r.id
          )
         WHERE r.space_id = $1
           AND r.status NOT IN ('cancelled', 'failed')
         ORDER BY r.created_at DESC",
    )
    .bind(space_id)
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut by_node: HashMap<String, SummaryAccumulator> = HashMap::new();
    for row in rows {
        let node_id: String = row.try_get("node_id").map_err(db::sql_error)?;
        let platform_raw: String = row.try_get("platform_id").map_err(db::sql_error)?;
        let Ok(platform_id) = SocialPlatformId::parse(&platform_raw) else {
            continue;
        };
        let status_raw: String = row.try_get("status").map_err(db::sql_error)?;
        let Ok(status) = PublishDispatchStatus::parse(&status_raw) else {
            continue;
        };
        let created_at: i64 = row.try_get("created_at").map_err(db::sql_error)?;
        let updated_at: i64 = row.try_get("updated_at").map_err(db::sql_error)?;
        let baseline = row
            .try_get::<Option<i64>, _>("source_updated_at")
            .unwrap_or(None)
            .unwrap_or(created_at);
        let live_updated: Option<i64> = row.try_get("live_node_updated_at").unwrap_or(None);
        let views = row
            .try_get::<Option<i64>, _>("views")
            .unwrap_or(None)
            .unwrap_or(0);
        let engagement = row
            .try_get::<Option<i64>, _>("likes")
            .unwrap_or(None)
            .unwrap_or(0)
            + row
                .try_get::<Option<i64>, _>("comments")
                .unwrap_or(None)
                .unwrap_or(0)
            + row
                .try_get::<Option<i64>, _>("favorites")
                .unwrap_or(None)
                .unwrap_or(0)
            + row
                .try_get::<Option<i64>, _>("shares")
                .unwrap_or(None)
                .unwrap_or(0);

        let entry = by_node.entry(node_id).or_default();
        entry.total_count += 1;
        if status == PublishDispatchStatus::Published {
            entry.published_count += 1;
        } else if status == PublishDispatchStatus::Scheduled {
            entry.scheduled_count += 1;
        }
        entry.total_views += views;
        entry.total_engagement += engagement;
        if live_updated.is_some_and(|live| live > baseline) {
            entry.has_source_drift = true;
        }
        if entry.seen_platforms.insert(platform_id) {
            entry.platforms.push(platform_id);
        }
        entry.latest_activity_at = entry.latest_activity_at.max(updated_at);
    }

    let mut result: Vec<NodePublishSummary> = by_node
        .into_iter()
        .map(|(node_id, acc)| NodePublishSummary {
            node_id,
            published_count: acc.published_count,
            scheduled_count: acc.scheduled_count,
            total_count: acc.total_count,
            total_views: acc.total_views,
            total_engagement: acc.total_engagement,
            has_source_drift: acc.has_source_drift,
            platforms: acc.platforms,
            latest_activity_at: acc.latest_activity_at,
        })
        .collect();
    result.sort_by(|a, b| b.latest_activity_at.cmp(&a.latest_activity_at));
    Ok(result)
}
