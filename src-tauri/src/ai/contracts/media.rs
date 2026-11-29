use futures::future::BoxFuture;
use reqwest::header::HeaderMap;
use serde::{Deserialize, Serialize};
use tokio_util::sync::CancellationToken;

use super::model_spec::{ImageInputMode, ImageModelSpec, VideoInputMode, VideoModelSpec};
use crate::ai::transport::SecurityContext;
use crate::foundation::app_error::{AppError, AppResult};

/// The operation is explicit at the capability boundary. Adapters receive only
/// the references belonging to the selected operation and cannot reinterpret
/// an arbitrary vector as a different generation mode.
#[derive(Debug, Clone)]
pub enum ImageTaskInput {
    TextToImage,
    ImageToImage { image: ImageReference },
    MultiReference { images: Vec<ImageReference> },
}

impl ImageTaskInput {
    pub fn from_references(mut references: Vec<ImageReference>) -> Self {
        match references.len() {
            0 => Self::TextToImage,
            1 => Self::ImageToImage {
                image: references.remove(0),
            },
            _ => Self::MultiReference { images: references },
        }
    }

    pub fn mode(&self) -> ImageInputMode {
        match self {
            Self::TextToImage => ImageInputMode::TextToImage,
            Self::ImageToImage { .. } => ImageInputMode::ImageToImage,
            Self::MultiReference { .. } => ImageInputMode::MultiReference,
        }
    }

    pub fn references(&self) -> &[ImageReference] {
        match self {
            Self::TextToImage => &[],
            Self::ImageToImage { image } => std::slice::from_ref(image),
            Self::MultiReference { images } => images,
        }
    }

    pub fn reference_count(&self) -> usize {
        self.references().len()
    }
}

#[derive(Debug, Clone)]
pub struct ImageGenerationInput {
    pub prompt: String,
    /// Requested output frame. Reference-based edits may retain their source frame.
    pub aspect_ratio: Option<String>,
    pub input: ImageTaskInput,
}

impl ImageGenerationInput {
    pub fn references(&self) -> &[ImageReference] {
        self.input.references()
    }

    pub fn require_aspect_ratio(&self) -> AppResult<&str> {
        self.aspect_ratio
            .as_deref()
            .ok_or_else(|| AppError::invalid("A text-to-image request needs an aspect ratio"))
    }
}

#[derive(Debug, Clone)]
pub struct ImageReference {
    pub png: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Copy)]
pub struct ImageReferenceSupport {
    pub max_images: u8,
    pub max_bytes_per_image: usize,
}

#[derive(Debug, Clone)]
pub struct GeneratedImage {
    pub bytes: Vec<u8>,
    pub provider: String,
    pub model: String,
    pub revised_prompt: Option<String>,
}

pub trait ImageGenerationCapability: Send + Sync {
    fn generate<'a>(
        &'a self,
        ctx: &'a SecurityContext,
        req: &'a ImageGenerationInput,
        cancellation: &'a CancellationToken,
    ) -> BoxFuture<'a, AppResult<GeneratedImage>>;

    /// Returns the operations supported by this exact model identifier.
    /// Adapters may keep the default text-only spec or reject unknown model IDs.
    fn model_spec(&self, provider: &str, model: &str) -> Option<ImageModelSpec> {
        Some(ImageModelSpec::from_reference_support(
            self.reference_support(provider, model),
        ))
    }

    /// Reference-media limits for this exact model. None means text input only.
    fn reference_support(&self, _provider: &str, _model: &str) -> Option<ImageReferenceSupport> {
        None
    }
}

/// Role-aware video input. A last frame cannot be mistaken for an unordered
/// reference, and the provider adapter must handle every variant explicitly.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VideoTaskInput {
    TextToVideo,
    ImageToVideo {
        image: String,
    },
    FirstLastFrame {
        first_frame: String,
        last_frame: String,
    },
    ReferenceImages {
        images: Vec<String>,
    },
}

impl VideoTaskInput {
    pub fn validate_reference_count(mode: VideoInputMode, count: usize) -> AppResult<()> {
        let valid = match mode {
            VideoInputMode::TextToVideo => count == 0,
            VideoInputMode::ImageToVideo => count == 1,
            VideoInputMode::FirstLastFrame => count == 2,
            VideoInputMode::ReferenceImages => count > 0,
        };
        if valid {
            Ok(())
        } else {
            Err(AppError::invalid(format!(
                "{mode:?} requires a different number of reference images"
            )))
        }
    }

    pub fn from_mode(mode: VideoInputMode, references: Vec<String>) -> AppResult<Self> {
        Self::validate_reference_count(mode, references.len())?;
        match (mode, references.as_slice()) {
            (VideoInputMode::TextToVideo, []) => Ok(Self::TextToVideo),
            (VideoInputMode::ImageToVideo, [image]) => Ok(Self::ImageToVideo {
                image: image.clone(),
            }),
            (VideoInputMode::FirstLastFrame, [first_frame, last_frame]) => {
                Ok(Self::FirstLastFrame {
                    first_frame: first_frame.clone(),
                    last_frame: last_frame.clone(),
                })
            }
            (VideoInputMode::ReferenceImages, _) => {
                Ok(Self::ReferenceImages { images: references })
            }
            _ => unreachable!("reference count was validated"),
        }
    }

    pub fn mode(&self) -> VideoInputMode {
        match self {
            Self::TextToVideo => VideoInputMode::TextToVideo,
            Self::ImageToVideo { .. } => VideoInputMode::ImageToVideo,
            Self::FirstLastFrame { .. } => VideoInputMode::FirstLastFrame,
            Self::ReferenceImages { .. } => VideoInputMode::ReferenceImages,
        }
    }

    pub fn reference_count(&self) -> usize {
        match self {
            Self::TextToVideo => 0,
            Self::ImageToVideo { .. } => 1,
            Self::FirstLastFrame { .. } => 2,
            Self::ReferenceImages { images } => images.len(),
        }
    }

    pub fn map_references(
        self,
        mut map: impl FnMut(String) -> AppResult<String>,
    ) -> AppResult<Self> {
        match self {
            Self::TextToVideo => Ok(Self::TextToVideo),
            Self::ImageToVideo { image } => Ok(Self::ImageToVideo { image: map(image)? }),
            Self::FirstLastFrame {
                first_frame,
                last_frame,
            } => Ok(Self::FirstLastFrame {
                first_frame: map(first_frame)?,
                last_frame: map(last_frame)?,
            }),
            Self::ReferenceImages { images } => Ok(Self::ReferenceImages {
                images: images.into_iter().map(&mut map).collect::<AppResult<Vec<_>>>()?,
            }),
        }
    }
}

#[derive(Debug, Clone)]
pub struct VideoGenerationInput {
    pub prompt: String,
    pub ratio: String,
    pub duration_seconds: u8,
    pub input: VideoTaskInput,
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
    /// Returns a specification only for concrete model identifiers verified by this adapter.
    fn model_spec(&self, model: &str) -> Option<VideoModelSpec>;

    /// Whether the provider can fetch reference media through public URLs.
    fn accepts_reference_urls(&self) -> bool;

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
