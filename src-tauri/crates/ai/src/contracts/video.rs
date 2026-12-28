//! What a video generation task asks for, and how it is delivered.

use futures::future::BoxFuture;
use reqwest::header::HeaderMap;
use serde::{Deserialize, Serialize};
use tokio_util::sync::CancellationToken;

use super::reference::{MediaForm, MediaReference};
use super::SecurityContext;
use knovum_foundation::app_error::AppResult;

/// The frame a generated video is asked for. A narrower vocabulary than an
/// image's, because a video is played: the three frames a player fills.
#[derive(
    Clone,
    Copy,
    Debug,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    schemars::JsonSchema,
    ts_rs::TS,
)]
#[ts(export_to = "ai/")]
pub enum VideoAspectRatio {
    #[serde(rename = "1:1")]
    Square,
    #[serde(rename = "16:9")]
    Widescreen,
    #[serde(rename = "9:16")]
    Vertical,
    #[serde(rename = "4:3")]
    Standard,
    #[serde(rename = "3:4")]
    ClassicPortrait,
}

impl VideoAspectRatio {
    pub const ALL: [Self; 5] = [
        Self::Widescreen,
        Self::Vertical,
        Self::Square,
        Self::Standard,
        Self::ClassicPortrait,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Square => "1:1",
            Self::Widescreen => "16:9",
            Self::Vertical => "9:16",
            Self::Standard => "4:3",
            Self::ClassicPortrait => "3:4",
        }
    }
}

/// What a video model can be asked to generate from. These are distinct API
/// requests, not one request with more pictures attached: a first frame and a
/// last frame travel in fields of their own, and a reference set travels in
/// neither.
#[derive(
    Clone,
    Copy,
    Debug,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    schemars::JsonSchema,
    ts_rs::TS,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "kebab-case")]
pub enum VideoInputMode {
    TextToVideo,
    ImageToVideo,
    FirstLastFrame,
    ReferenceImages,
}

impl VideoInputMode {
    /// The phrase an error names this mode with.
    pub const fn label(self) -> &'static str {
        match self {
            Self::TextToVideo => "generating a video from a prompt",
            Self::ImageToVideo => "generating a video from a first frame",
            Self::FirstLastFrame => "generating a video from a first and a last frame",
            Self::ReferenceImages => "generating a video from reference images",
        }
    }
}

/// What the person asked a video model to generate from. One variant per input
/// mode a model can declare, so intent survives from the canvas to the API.
///
/// `M` is the media the task carries: rendered pixels on the way in, and the
/// delivered reference an adapter reads on the way out.
#[derive(Debug, Clone)]
pub enum VideoTaskInput<M> {
    TextToVideo,
    ImageToVideo { first_frame: M },
    FirstLastFrame { first_frame: M, last_frame: M },
    ReferenceImages { images: Vec<M> },
}

impl<M> VideoTaskInput<M> {
    pub fn mode(&self) -> VideoInputMode {
        match self {
            Self::TextToVideo => VideoInputMode::TextToVideo,
            Self::ImageToVideo { .. } => VideoInputMode::ImageToVideo,
            Self::FirstLastFrame { .. } => VideoInputMode::FirstLastFrame,
            Self::ReferenceImages { .. } => VideoInputMode::ReferenceImages,
        }
    }

    /// Every picture this task carries, in the order the person gave them.
    pub fn media(&self) -> Vec<&M> {
        match self {
            Self::TextToVideo => Vec::new(),
            Self::ImageToVideo { first_frame } => vec![first_frame],
            Self::FirstLastFrame {
                first_frame,
                last_frame,
            } => vec![first_frame, last_frame],
            Self::ReferenceImages { images } => images.iter().collect(),
        }
    }
}

/// How a video model handles synchronized audio generation.
#[derive(
    Clone,
    Copy,
    Debug,
    PartialEq,
    Eq,
    Hash,
    Serialize,
    Deserialize,
    schemars::JsonSchema,
    ts_rs::TS,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum VideoAudioMode {
    None,
    Always,
    Optional,
}

#[derive(Debug, Clone)]
pub struct VideoGenerationInput {
    pub prompt: String,
    pub aspect_ratio: VideoAspectRatio,
    pub duration_seconds: u16,
    pub resolution: Option<String>,
    pub audio: Option<bool>,
    pub task: VideoTaskInput<MediaReference>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoGenerationSubmission {
    pub operation_id: String,
    pub provider: String,
    pub model: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum VideoGenerationStatus {
    Pending { progress_pct: Option<u8> },
    Processing { progress_pct: Option<u8> },
    Succeeded { video_url: String },
    Failed { error_message: String },
}

#[derive(Debug, Clone)]
pub struct GeneratedVideo {
    pub bytes: Vec<u8>,
    pub provider: String,
    pub model: String,
    pub operation_id: String,
}

pub type VideoGenerationStageCallback<'a> =
    Box<dyn Fn(&str) -> Result<(), String> + Send + Sync + 'a>;

pub trait VideoGenerationCapability: Send + Sync {
    /// The reference forms this API takes, most preferred first.
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[MediaForm::PublicUrl, MediaForm::InlineBase64]
    }

    /// Auth headers the provider requires on its own result URLs (Gemini's
    /// file CDN, OpenRouter's unsigned content URL). Public URLs need none.
    fn result_download_headers(
        &self,
        ctx: &SecurityContext,
        url: &reqwest::Url,
    ) -> AppResult<HeaderMap> {
        let _ = (ctx, url);
        Ok(HeaderMap::new())
    }

    fn submit<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
    ) -> BoxFuture<'a, AppResult<VideoGenerationSubmission>>;

    fn status<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        operation_id: &'a str,
    ) -> BoxFuture<'a, AppResult<VideoGenerationStatus>>;

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a VideoGenerationInput,
        cancellation: &'a CancellationToken,
        stage: VideoGenerationStageCallback<'a>,
    ) -> BoxFuture<'a, AppResult<GeneratedVideo>>;
}
