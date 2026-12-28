use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::platform::SocialPlatformId;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MetricsSyncTarget {
    pub record_id: String,
    pub space_id: String,
    pub platform_id: SocialPlatformId,
    pub title: String,
    pub external_url: Option<String>,
    pub status: String,
    pub created_at: i64,
    pub scheduled_at: Option<i64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QueuedMetricsSyncJob {
    pub kind: &'static str,
    pub sync_id: String,
    pub targets: Vec<MetricsSyncTarget>,
    pub created_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishMetricsSnapshot {
    pub views: Option<i64>,
    pub likes: Option<i64>,
    pub comments: Option<i64>,
    pub favorites: Option<i64>,
    pub shares: Option<i64>,
    pub views_delta: Option<i64>,
    pub likes_delta: Option<i64>,
    pub collected_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct NodePublishSummary {
    pub node_id: String,
    pub published_count: u32,
    pub scheduled_count: u32,
    pub total_count: u32,
    pub total_views: i64,
    pub total_engagement: i64,
    pub has_source_drift: bool,
    pub platforms: Vec<SocialPlatformId>,
    pub latest_activity_at: i64,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishMetricsSyncPhase {
    Queued,
    Running,
    Completed,
    Failed,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishMetricsPlatformStatus {
    Synced,
    NotLoggedIn,
    Unsupported,
    NoMatches,
    Failed,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishMetricsPlatformOutcome {
    pub platform_id: SocialPlatformId,
    pub status: PublishMetricsPlatformStatus,
    pub matched_count: u32,
    pub backfilled_urls: u32,
    pub message: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishMetricsSyncUpdate {
    pub sync_id: String,
    pub phase: PublishMetricsSyncPhase,
    pub target_count: u32,
    pub updated_count: u32,
    pub backfilled_url_count: u32,
    pub step_message: Option<String>,
    pub platform_outcomes: Vec<PublishMetricsPlatformOutcome>,
    pub error_message: Option<String>,
    pub updated_at: i64,
}
