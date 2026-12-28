use crate::contracts::{VideoAspectRatio, VideoAudioMode, VideoInputMode};

/// The lengths a duration control offers before a model narrows them. One
/// constant, read by the catalog that materialises a model's lengths and by the
/// Space Action schema that publishes them.
pub const PRODUCT_VIDEO_LENGTHS: [u16; 3] = [5, 10, 15];

/// How long a model can run, as its vendor publishes it: either a span of whole
/// seconds or a handful of fixed lengths.
///
/// This is catalog-authoring vocabulary. A spec carries the lengths it
/// materialises into, so validation and the duration control read one list
/// instead of each re-deriving it from the vendor's shape.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct VideoDurationSpan {
    pub min_seconds: u16,
    pub max_seconds: u16,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum VideoDuration {
    /// Any whole second inside this span.
    Span(VideoDurationSpan),
    /// Only these lengths.
    Choices { seconds: Vec<u16> },
}

impl VideoDuration {
    pub fn span(min_seconds: u16, max_seconds: u16) -> Self {
        Self::Span(VideoDurationSpan {
            min_seconds,
            max_seconds,
        })
    }

    pub fn choices(seconds: impl Into<Vec<u16>>) -> Self {
        Self::Choices {
            seconds: seconds.into(),
        }
    }

    /// A single fixed length, which is what most of the older models publish.
    pub fn fixed(seconds: u16) -> Self {
        Self::span(seconds, seconds)
    }

    /// The lengths this model offers: its own enumerated lengths, or the
    /// product's usual lengths that fit inside its span. A span too narrow for
    /// any of those offers its own ends, so no model ends up with no length at
    /// all.
    pub fn offered(&self) -> Vec<u16> {
        match self {
            Self::Choices { seconds } => seconds.clone(),
            Self::Span(span) => {
                let mut offered = PRODUCT_VIDEO_LENGTHS
                    .into_iter()
                    .filter(|seconds| (span.min_seconds..=span.max_seconds).contains(seconds))
                    .collect::<Vec<_>>();
                if offered.is_empty() {
                    offered.push(span.min_seconds);
                    if span.max_seconds != span.min_seconds {
                        offered.push(span.max_seconds);
                    }
                }
                offered
            }
        }
    }
}

/// What one video model accepts, and how much of it.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct VideoModelSpec {
    pub input_modes: Vec<VideoInputMode>,
    /// The frames the model honours. Empty when the API takes the frame from the
    /// picture it is given instead of from a requested ratio.
    pub aspect_ratios: Vec<VideoAspectRatio>,
    /// The lengths a duration control offers for this model, and the only ones
    /// a request may carry.
    pub durations_seconds: Vec<u16>,
    /// How many pictures the `reference-images` mode takes; the frame modes take
    /// exactly the frames they name.
    pub max_reference_images: u8,
    pub max_bytes_per_image: u32,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolutions: Option<Vec<String>>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_resolution: Option<String>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audio_mode: Option<VideoAudioMode>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_audio: Option<bool>,
}

impl VideoModelSpec {
    pub fn supports(&self, mode: VideoInputMode) -> bool {
        self.input_modes.contains(&mode)
    }

    /// How many pictures this mode carries, which is what a request is checked
    /// against before anything is uploaded.
    pub fn reference_budget(&self, mode: VideoInputMode) -> usize {
        match mode {
            VideoInputMode::TextToVideo => 0,
            VideoInputMode::ImageToVideo => 1,
            VideoInputMode::FirstLastFrame => 2,
            VideoInputMode::ReferenceImages => usize::from(self.max_reference_images),
        }
    }
}
