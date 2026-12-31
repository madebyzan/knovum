use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::contracts::{
    PublishAssetKind, PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus,
    PublishRecordSource, StagedPublishAsset,
};
use super::platform::SocialPlatformId;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishCoverAspect {
    #[serde(rename = "2.35:1")]
    WechatBanner,
    #[serde(rename = "16:9")]
    Widescreen,
    #[serde(rename = "4:3")]
    Standard,
    #[serde(rename = "3:4")]
    Portrait,
}

impl PublishCoverAspect {
    pub(crate) fn file_slug(self) -> &'static str {
        match self {
            Self::WechatBanner => "2x35x1",
            Self::Widescreen => "16x9",
            Self::Standard => "4x3",
            Self::Portrait => "3x4",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum EmbeddedPublishBrowserAction {
    Back,
    Forward,
    Reload,
    Stop,
    Print,
    ClearData,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum EmbeddedPublishBrowserUserAgent {
    #[default]
    Desktop,
    Mobile,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct EmbeddedPublishBrowserUpdate {
    pub tab_id: String,
    pub url: Option<String>,
    pub title: Option<String>,
    pub loading: Option<bool>,
    pub can_go_back: Option<bool>,
    pub can_go_forward: Option<bool>,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct EmbeddedPublishBrowserDownload {
    pub tab_id: String,
    pub file_name: String,
    pub path: Option<String>,
    pub success: bool,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct EmbeddedPublishBrowserOpenTab {
    pub source_tab_id: String,
    pub url: String,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct CollectPublishSourcesRequest {
    pub space_id: String,
    pub node_ids: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct StagePublishAssetRequest {
    pub file_name: String,
    pub mime_type: String,
    pub base64_data: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub kind: PublishAssetKind,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct StagePublishMediaFileRequest {
    pub file_path: String,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PreparePublishCoverRequest {
    pub source_asset_path: String,
    pub aspect: PublishCoverAspect,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct CreatePublishDispatchRequest {
    pub space_id: String,
    pub platform_id: SocialPlatformId,
    pub delivery_channel: PublishDeliveryChannel,
    pub payload: PublishDispatchPayload,
    pub sources: Vec<PublishRecordSource>,
    pub approved_assets: Vec<StagedPublishAsset>,
    pub user_confirmed_outbound: bool,
    #[serde(default)]
    pub force: bool,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct UpdatePublishRecordStatusRequest {
    pub space_id: String,
    pub record_id: String,
    pub status: PublishDispatchStatus,
    pub external_url: Option<String>,
    pub error_message: Option<String>,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct ListPublishRecordsRequest {
    pub space_id: Option<String>,
    pub node_id: Option<String>,
    pub platform_id: Option<SocialPlatformId>,
    pub limit: Option<u32>,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct ListNodePublishSummariesRequest {
    pub space_id: String,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct ListPublishMetricsSeriesRequest {
    pub space_id: Option<String>,
    pub days: Option<u32>,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct StartPublishMetricsSyncRequest {
    pub space_id: Option<String>,
    pub record_ids: Option<Vec<String>>,
    pub delivery_channel: PublishDeliveryChannel,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct ExportPublishBundleRequest {
    pub destination_dir: String,
    pub platform_id: SocialPlatformId,
    pub payload: PublishDispatchPayload,
    pub approved_assets: Vec<StagedPublishAsset>,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct HostPublishClipboardRequest {
    pub body_html: String,
    pub body_markdown: String,
    pub approved_assets: Vec<StagedPublishAsset>,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct HostedPublishClipboardResult {
    pub body_html: String,
    pub body_markdown: String,
    pub hosted_count: u32,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct OpenManagedChromeLoginRequest {
    pub platform_id: SocialPlatformId,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct EmbeddedPublishBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct OpenEmbeddedPublishBrowserRequest {
    pub tab_id: String,
    pub url: String,
    pub bounds: EmbeddedPublishBounds,
    #[serde(default)]
    pub user_agent: EmbeddedPublishBrowserUserAgent,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct SyncEmbeddedPublishBrowserRequest {
    pub tab_id: String,
    pub bounds: EmbeddedPublishBounds,
    pub visible: bool,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct NavigateEmbeddedPublishBrowserRequest {
    pub tab_id: String,
    pub action: EmbeddedPublishBrowserAction,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct SetEmbeddedPublishBrowserZoomRequest {
    pub tab_id: String,
    pub zoom: f64,
}

pub(crate) enum PublishReportError {
    Invalid(String),
    NotFound(String),
    Forbidden(String),
    Conflict(String),
    Internal(String),
}

impl PublishReportError {
    pub(crate) fn message(&self) -> &str {
        match self {
            Self::Invalid(msg)
            | Self::NotFound(msg)
            | Self::Forbidden(msg)
            | Self::Conflict(msg)
            | Self::Internal(msg) => msg,
        }
    }
}

pub(crate) fn validate_external_url(raw: Option<&str>) -> Result<Option<String>, String> {
    let Some(trimmed) = raw.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    let parsed = url::Url::parse(trimmed).map_err(|_| {
        "External URL must be a valid credential-free http:// or https:// URL".to_owned()
    })?;
    if !matches!(parsed.scheme(), "http" | "https")
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("External URL must be a credential-free http:// or https:// URL".to_owned());
    }
    Ok(Some(trimmed.to_owned()))
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct FindInEmbeddedPublishBrowserRequest {
    pub tab_id: String,
    pub query: String,
    pub forward: bool,
}
