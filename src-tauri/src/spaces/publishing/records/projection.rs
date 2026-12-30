use std::collections::BTreeSet;

use serde::Serialize;

use super::super::{
    contracts::{
        PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus,
        PublishMetricsSnapshot, PublishRecord,
    },
    platform::SocialPlatformId,
};

const MAX_DISPLAY_TITLE_CHARS: usize = 100;

#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PublishOverviewStats {
    pub total_count: u32,
    pub published_count: u32,
    pub scheduled_count: u32,
    pub draft_count: u32,
    pub total_views: i64,
    pub views_delta: i64,
    pub total_engagement: i64,
    pub last_synced_at: Option<i64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PublishRecordSummary {
    pub record_id: String,
    pub space_id: String,
    pub space_title: Option<String>,
    pub platform_id: SocialPlatformId,
    pub delivery_channel: PublishDeliveryChannel,
    pub status: PublishDispatchStatus,
    pub title: String,
    pub external_url: Option<String>,
    pub scheduled_at: Option<i64>,
    pub published_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    pub latest_metrics: Option<PublishMetricsSnapshot>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PublishRecordsFeed {
    pub overview: PublishOverviewStats,
    pub records: Vec<PublishRecordSummary>,
}

fn truncate_chars(text: &str, max_chars: usize) -> String {
    let mut chars = text.chars();
    let prefix: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{prefix}…")
    } else {
        prefix
    }
}

pub(crate) fn resolve_record_display_title(payload: &PublishDispatchPayload) -> String {
    let direct = payload.title.trim();
    if !direct.is_empty() {
        return truncate_chars(direct, MAX_DISPLAY_TITLE_CHARS);
    }
    if let Some(line) = payload
        .plain_text
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
    {
        return truncate_chars(line, MAX_DISPLAY_TITLE_CHARS);
    }
    if let Some(segment) = payload
        .thread_items
        .iter()
        .map(|item| item.text.trim())
        .find(|text| !text.is_empty())
    {
        return truncate_chars(segment, MAX_DISPLAY_TITLE_CHARS);
    }
    String::new()
}

pub(crate) fn build_publish_records_feed(
    records: Vec<PublishRecord>,
    allowed_spaces: Option<&BTreeSet<String>>,
    limit: usize,
) -> PublishRecordsFeed {
    let mut overview = PublishOverviewStats::default();
    let mut summaries = Vec::with_capacity(limit.min(records.len()));

    for record in records {
        if let Some(allowed) = allowed_spaces {
            if !allowed.contains(&record.space_id) {
                continue;
            }
        }
        if record.status == PublishDispatchStatus::Cancelled {
            continue;
        }

        overview.total_count = overview.total_count.saturating_add(1);
        match record.status {
            PublishDispatchStatus::Published => {
                overview.published_count = overview.published_count.saturating_add(1);
            }
            PublishDispatchStatus::Scheduled => {
                overview.scheduled_count = overview.scheduled_count.saturating_add(1);
            }
            PublishDispatchStatus::Draft
            | PublishDispatchStatus::ReadyToPublish
            | PublishDispatchStatus::PartialFilled => {
                overview.draft_count = overview.draft_count.saturating_add(1);
            }
            _ => {}
        }

        if let Some(metrics) = &record.latest_metrics {
            let views = metrics.views.unwrap_or(0).max(0);
            let likes = metrics.likes.unwrap_or(0).max(0);
            let comments = metrics.comments.unwrap_or(0).max(0);
            let favorites = metrics.favorites.unwrap_or(0).max(0);
            let shares = metrics.shares.unwrap_or(0).max(0);
            overview.total_views += views;
            overview.views_delta += metrics.views_delta.unwrap_or(0);
            overview.total_engagement += likes + comments + favorites + shares;
            overview.last_synced_at = Some(
                overview
                    .last_synced_at
                    .map_or(metrics.collected_at, |prev| prev.max(metrics.collected_at)),
            );
        }

        if summaries.len() < limit {
            let title = resolve_record_display_title(&record.payload);
            summaries.push(PublishRecordSummary {
                record_id: record.id,
                space_id: record.space_id,
                space_title: record.space_title,
                platform_id: record.platform_id,
                delivery_channel: record.delivery_channel,
                status: record.status,
                title,
                external_url: record.external_url,
                scheduled_at: record.scheduled_at,
                published_at: record.published_at,
                created_at: record.created_at,
                updated_at: record.updated_at,
                latest_metrics: record.latest_metrics,
            });
        }
    }

    PublishRecordsFeed {
        overview,
        records: summaries,
    }
}
