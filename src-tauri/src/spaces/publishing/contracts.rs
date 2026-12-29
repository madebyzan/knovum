use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{metrics_contracts::PublishMetricsSnapshot, platform::SocialPlatformId};

pub(crate) const MAX_PUBLISH_ASSET_BYTES: usize = 20 * 1024 * 1024;
pub(crate) const MAX_PUBLISH_VIDEO_BYTES: usize = 2 * 1024 * 1024 * 1024;
pub(crate) const MAX_PUBLISH_SOURCES: usize = 24;
pub(crate) const MAX_PUBLISH_TAGS: usize = 30;

macro_rules! wire_enum_codec {
    ($ty:ident, $err:literal, { $($variant:ident => $wire:literal),+ $(,)? }) => {
        impl $ty {
            pub fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $wire,)+
                }
            }

            pub fn parse(raw: &str) -> Result<Self, String> {
                match raw {
                    $($wire => Ok(Self::$variant),)+
                    _ => Err(format!(concat!($err, ": {}"), raw)),
                }
            }
        }
    };
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishDeliveryChannel {
    BrowserExtension,
    ManagedChromeCdp,
}

wire_enum_codec!(PublishDeliveryChannel, "Unsupported publish channel", {
    BrowserExtension => "browser_extension",
    ManagedChromeCdp => "managed_chrome_cdp",
});

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishDispatchStatus {
    Draft,
    Queued,
    Preflight,
    OpeningBrowser,
    WaitingLogin,
    UploadingAssets,
    FillingContent,
    AwaitingUpload,
    Verifying,
    ReadyToPublish,
    PartialFilled,
    Scheduled,
    Published,
    Failed,
    Cancelled,
}

wire_enum_codec!(PublishDispatchStatus, "Unsupported publish status", {
    Draft => "draft",
    Queued => "queued",
    Preflight => "preflight",
    OpeningBrowser => "opening_browser",
    WaitingLogin => "waiting_login",
    UploadingAssets => "uploading_assets",
    FillingContent => "filling_content",
    AwaitingUpload => "awaiting_upload",
    Verifying => "verifying",
    ReadyToPublish => "ready_to_publish",
    PartialFilled => "partial_filled",
    Scheduled => "scheduled",
    Published => "published",
    Failed => "failed",
    Cancelled => "cancelled",
});

impl PublishDispatchStatus {
    pub fn is_terminal(self) -> bool {
        matches!(self, Self::Published | Self::Failed | Self::Cancelled)
    }

    pub fn is_active_lock(self) -> bool {
        matches!(
            self,
            Self::Queued
                | Self::Preflight
                | Self::OpeningBrowser
                | Self::WaitingLogin
                | Self::UploadingAssets
                | Self::FillingContent
                | Self::AwaitingUpload
                | Self::Verifying
        )
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishFailureCategory {
    NotLoggedIn,
    SelectorChanged,
    EditorRejected,
    UploadFailed,
    DriverOffline,
    Timeout,
    Unknown,
}

wire_enum_codec!(PublishFailureCategory, "Unsupported publish failure category", {
    NotLoggedIn => "not_logged_in",
    SelectorChanged => "selector_changed",
    EditorRejected => "editor_rejected",
    UploadFailed => "upload_failed",
    DriverOffline => "driver_offline",
    Timeout => "timeout",
    Unknown => "unknown",
});

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishFieldStatus {
    Verified,
    Missing,
    Mismatch,
    Skipped,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishFieldDiagnostic {
    pub field: String,
    pub status: PublishFieldStatus,
    pub expected_summary: Option<String>,
    pub actual_summary: Option<String>,
    pub message: Option<String>,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishAssetKind {
    Image,
    Video,
    Chart,
    Cover,
    RenderedCard,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishSourceAsset {
    pub asset_id: String,
    pub node_id: String,
    pub file_name: String,
    pub mime_type: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_seconds: Option<u64>,
    pub thumbnail_path: Option<String>,
    pub byte_size: u64,
    pub asset_path: String,
    pub kind: PublishAssetKind,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishSourceCitation {
    pub label: String,
    pub url: Option<String>,
    pub source_node_id: String,
    pub quoted_text: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishLinkedNodePreview {
    pub node_id: String,
    pub kind: String,
    pub title: String,
    pub relation_kind: String,
    pub excerpt: String,
    pub is_private_source: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishSourceNode {
    pub node_id: String,
    pub space_id: String,
    pub kind: String,
    pub title: String,
    pub own_text: String,
    pub quoted_excerpts: Vec<String>,
    pub citations: Vec<PublishSourceCitation>,
    pub assets: Vec<PublishSourceAsset>,
    pub linked_nodes: Vec<PublishLinkedNodePreview>,
    pub is_private_source: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishThreadSegment {
    pub id: String,
    pub text: String,
    pub asset_ids: Vec<String>,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishPostMode {
    Post,
    Article,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishDispatchPayload {
    pub title: String,
    pub subtitle: Option<String>,
    pub digest: Option<String>,
    pub body_markdown: String,
    pub body_html: String,
    pub plain_text: String,
    pub thread_items: Vec<PublishThreadSegment>,
    pub tags: Vec<String>,
    pub citations: Vec<PublishSourceCitation>,
    pub theme_id: Option<String>,
    pub cover_asset_id: Option<String>,
    pub subreddit: Option<String>,
    #[serde(default)]
    pub scheduled_at: Option<i64>,
    #[serde(default)]
    pub post_mode: Option<PublishPostMode>,
    pub asset_ids: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishRecordSource {
    pub node_id: String,
    pub sort_order: i32,
    pub source_kind: String,
    pub source_title: String,
    pub included_evidence: bool,
    pub included_assets: bool,
    pub included_citations: bool,
    #[serde(default)]
    pub source_updated_at: Option<i64>,
    #[serde(default)]
    pub has_source_drift: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishRecord {
    pub id: String,
    pub space_id: String,
    #[serde(default)]
    pub space_title: Option<String>,
    pub platform_id: SocialPlatformId,
    pub delivery_channel: PublishDeliveryChannel,
    pub status: PublishDispatchStatus,
    pub failure_category: Option<PublishFailureCategory>,
    pub diagnostics: Vec<PublishFieldDiagnostic>,
    pub screenshot_path: Option<String>,
    pub content_hash: String,
    pub scheduled_at: Option<i64>,
    pub payload: PublishDispatchPayload,
    pub external_url: Option<String>,
    pub error_message: Option<String>,
    pub sources: Vec<PublishRecordSource>,
    #[serde(default)]
    pub latest_metrics: Option<PublishMetricsSnapshot>,
    #[serde(default)]
    pub has_source_drift: bool,
    pub created_at: i64,
    pub updated_at: i64,
    pub published_at: Option<i64>,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishJobUpdate {
    pub record_id: String,
    pub space_id: String,
    pub platform_id: SocialPlatformId,
    pub delivery_channel: PublishDeliveryChannel,
    pub status: PublishDispatchStatus,
    pub failure_category: Option<PublishFailureCategory>,
    pub diagnostics: Vec<PublishFieldDiagnostic>,
    pub screenshot_path: Option<String>,
    pub step_message: Option<String>,
    pub external_url: Option<String>,
    pub error_message: Option<String>,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishCompanionSnapshot {
    pub connected: bool,
    pub last_heartbeat_at: Option<i64>,
    pub active_client_name: Option<String>,
    pub extension_version: Option<String>,
    pub pending_job_count: u32,
    pub managed_chrome_available: bool,
    pub managed_chrome_path: Option<String>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PublishReportError {
    NotFound(String),
    Forbidden(String),
    Conflict(String),
    Internal(String),
}

impl PublishReportError {
    pub(crate) fn message(&self) -> &str {
        match self {
            Self::NotFound(msg)
            | Self::Forbidden(msg)
            | Self::Conflict(msg)
            | Self::Internal(msg) => msg,
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct StagedPublishAsset {
    pub asset_id: String,
    pub file_name: String,
    pub mime_type: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_seconds: Option<u64>,
    pub thumbnail_path: Option<String>,
    #[serde(default)]
    pub faststart_ok: Option<bool>,
    pub byte_size: u64,
    pub asset_path: String,
    pub kind: PublishAssetKind,
}
