use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

pub(crate) const MAX_PUBLISH_ASSET_BYTES: usize = 20 * 1024 * 1024;
pub(crate) const MAX_PUBLISH_VIDEO_BYTES: usize = 500 * 1024 * 1024;
pub(crate) const MAX_PUBLISH_SOURCES: usize = 24;
pub(crate) const MAX_PUBLISH_TAGS: usize = 20;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Hash, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SocialPlatformId {
    WechatOfficial,
    Xiaohongshu,
    Zhihu,
    Juejin,
    Csdn,
    X,
    Linkedin,
    Reddit,
    Youtube,
}

impl SocialPlatformId {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::WechatOfficial => "wechat_official",
            Self::Xiaohongshu => "xiaohongshu",
            Self::Zhihu => "zhihu",
            Self::Juejin => "juejin",
            Self::Csdn => "csdn",
            Self::X => "x",
            Self::Linkedin => "linkedin",
            Self::Reddit => "reddit",
            Self::Youtube => "youtube",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "wechat_official" => Ok(Self::WechatOfficial),
            "xiaohongshu" => Ok(Self::Xiaohongshu),
            "zhihu" => Ok(Self::Zhihu),
            "juejin" => Ok(Self::Juejin),
            "csdn" => Ok(Self::Csdn),
            "x" => Ok(Self::X),
            "linkedin" => Ok(Self::Linkedin),
            "reddit" => Ok(Self::Reddit),
            "youtube" => Ok(Self::Youtube),
            _ => Err(format!("Unsupported social platform: {raw}")),
        }
    }

    pub fn compose_url(self, subreddit: Option<&str>) -> String {
        match self {
            Self::WechatOfficial => "https://mp.weixin.qq.com/".to_owned(),
            Self::Xiaohongshu => "https://creator.xiaohongshu.com/publish/publish".to_owned(),
            Self::Zhihu => "https://zhuanlan.zhihu.com/write".to_owned(),
            Self::Juejin => "https://juejin.cn/editor/drafts/new?v=2".to_owned(),
            Self::Csdn => "https://editor.csdn.net/md/".to_owned(),
            Self::X => "https://x.com/compose/post".to_owned(),
            Self::Linkedin => "https://www.linkedin.com/feed/?shareActive=true".to_owned(),
            Self::Reddit => match subreddit.map(str::trim).filter(|s| !s.is_empty()) {
                Some(sub) => format!(
                    "https://www.reddit.com/r/{}/submit",
                    sub.trim_start_matches("r/")
                ),
                None => "https://www.reddit.com/submit".to_owned(),
            },
            Self::Youtube => "https://studio.youtube.com/".to_owned(),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishDeliveryChannel {
    BrowserExtension,
    BuiltinBrowser,
    ClipboardAndOpen,
}

impl PublishDeliveryChannel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::BrowserExtension => "browser_extension",
            Self::BuiltinBrowser => "builtin_browser",
            Self::ClipboardAndOpen => "clipboard_and_open",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "browser_extension" => Ok(Self::BrowserExtension),
            "builtin_browser" => Ok(Self::BuiltinBrowser),
            "clipboard_and_open" => Ok(Self::ClipboardAndOpen),
            _ => Err(format!("Unsupported publish channel: {raw}")),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum PublishDispatchStatus {
    Draft,
    Queued,
    OpeningBrowser,
    WaitingLogin,
    FillingContent,
    UploadingAssets,
    ReadyToPublish,
    Published,
    FallbackCopied,
    Failed,
    Cancelled,
}

impl PublishDispatchStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::Queued => "queued",
            Self::OpeningBrowser => "opening_browser",
            Self::WaitingLogin => "waiting_login",
            Self::FillingContent => "filling_content",
            Self::UploadingAssets => "uploading_assets",
            Self::ReadyToPublish => "ready_to_publish",
            Self::Published => "published",
            Self::FallbackCopied => "fallback_copied",
            Self::Failed => "failed",
            Self::Cancelled => "cancelled",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "draft" => Ok(Self::Draft),
            "queued" => Ok(Self::Queued),
            "opening_browser" => Ok(Self::OpeningBrowser),
            "waiting_login" => Ok(Self::WaitingLogin),
            "filling_content" => Ok(Self::FillingContent),
            "uploading_assets" => Ok(Self::UploadingAssets),
            "ready_to_publish" => Ok(Self::ReadyToPublish),
            "published" => Ok(Self::Published),
            "fallback_copied" => Ok(Self::FallbackCopied),
            "failed" => Ok(Self::Failed),
            "cancelled" => Ok(Self::Cancelled),
            _ => Err(format!("Unsupported publish status: {raw}")),
        }
    }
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
}

#[derive(Clone, Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct PublishRecord {
    pub id: String,
    pub space_id: String,
    pub platform_id: SocialPlatformId,
    pub delivery_channel: PublishDeliveryChannel,
    pub status: PublishDispatchStatus,
    pub payload: PublishDispatchPayload,
    pub external_url: Option<String>,
    pub error_message: Option<String>,
    pub sources: Vec<PublishRecordSource>,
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
    pub byte_size: u64,
    pub asset_path: String,
    pub kind: PublishAssetKind,
}
