//! What an image generation task asks for, and how it is delivered.

use futures::future::BoxFuture;
use serde::{Deserialize, Serialize};
use tokio_util::sync::CancellationToken;

use super::reference::{MediaForm, MediaReference};
use super::SecurityContext;
use knovum_foundation::app_error::AppResult;

/// The frame a generated image is asked for. Owned here because it is part of
/// what a model contract says, and every product surface offers the same five.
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
pub enum ImageAspectRatio {
    #[serde(rename = "1:1")]
    Square,
    #[serde(rename = "3:2")]
    Landscape,
    #[serde(rename = "2:3")]
    Portrait,
    #[serde(rename = "4:3")]
    Standard,
    #[serde(rename = "3:4")]
    ClassicPortrait,
    #[serde(rename = "16:9")]
    Widescreen,
    #[serde(rename = "9:16")]
    Vertical,
    #[serde(rename = "21:9")]
    Ultrawide,
}

impl ImageAspectRatio {
    pub const ALL: [Self; 8] = [
        Self::Square,
        Self::Landscape,
        Self::Portrait,
        Self::Standard,
        Self::ClassicPortrait,
        Self::Widescreen,
        Self::Vertical,
        Self::Ultrawide,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Square => "1:1",
            Self::Landscape => "3:2",
            Self::Portrait => "2:3",
            Self::Standard => "4:3",
            Self::ClassicPortrait => "3:4",
            Self::Widescreen => "16:9",
            Self::Vertical => "9:16",
            Self::Ultrawide => "21:9",
        }
    }
}

/// What an image model can be asked to do. A mode is a fact about the model,
/// published by its vendor: the product offers the modes a model has and refuses
/// the ones it does not, instead of sending a request the API cannot answer.
///
/// A prompt alone decides a `TextToImage` picture, so the prompt carries its
/// frame; one attached picture is the subject of an `ImageToImage` change;
/// several attached pictures guide one `MultiReference` picture.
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
pub enum ImageInputMode {
    TextToImage,
    ImageToImage,
    MultiReference,
}

impl ImageInputMode {
    /// The mode a request carrying this many pictures asks for.
    pub fn of(reference_count: usize) -> Self {
        match reference_count {
            0 => Self::TextToImage,
            1 => Self::ImageToImage,
            _ => Self::MultiReference,
        }
    }

    /// The phrase an error names this mode with.
    pub const fn label(self) -> &'static str {
        match self {
            Self::TextToImage => "generating an image from a prompt",
            Self::ImageToImage => "generating an image from one reference image",
            Self::MultiReference => "generating an image from several reference images",
        }
    }
}

#[derive(Debug, Clone)]
pub struct ImageGenerationInput {
    pub prompt: String,
    /// The frame the user asked for. `None` when nobody asked one: changing an
    /// attached picture keeps the picture's frame.
    pub aspect_ratio: Option<ImageAspectRatio>,
    /// Reference media the model must see, delivered as this adapter declared.
    pub references: Vec<MediaReference>,
}

#[derive(Debug, Clone)]
pub struct GeneratedImage {
    pub bytes: Vec<u8>,
    pub provider: String,
    pub model: String,
    pub revised_prompt: Option<String>,
}

pub trait ImageGenerationCapability: Send + Sync {
    /// The reference forms this API takes, most preferred first. Empty for an
    /// API whose image models take a prompt only.
    fn reference_forms(&self) -> &'static [MediaForm] {
        &[]
    }

    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>>;
}
