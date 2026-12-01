//! The verified model catalog.
//!
//! One entry per model family a vendor publishes for image or video generation,
//! read from that vendor's own API documentation and kept here as data. An entry
//! names the identifier it covers and the spec that identifier carries; a model
//! no entry covers is served by the vendor's protocol spec, which is the weaker
//! claim and says so.
//!
//! This module answers *what a model does*. How a request is turned into that
//! vendor's JSON stays with the adapter in `ai::providers`, and a test holds the
//! two to each other.

mod alibaba;
mod baidu;
mod google;
mod kling;
mod minimax;
mod openai;
mod openrouter;
mod sensenova;
mod siliconflow;
mod tencent;
mod text_and_vision;
mod together;
mod volcengine;
mod xai;
mod zhipu;

use std::sync::LazyLock;

use crate::ai::contracts::{
    ExecutionCapability as Capability, ImageAspectRatio, ProviderKind, VideoAspectRatio,
    VideoInputMode,
};
use crate::ai::models::spec::{ModelSpec, VideoDuration, VideoModelSpec};

/// One catalogued model family.
pub(super) struct CataloguedModel {
    /// The identifier, or the prefix that also covers dated snapshots such as
    /// `qwen-image-3.0-pro-2026-06-22`.
    pub pattern: &'static str,
    pub spec: ModelSpec,
}

/// What one vendor publishes.
pub(super) struct VendorCatalog {
    /// What the vendor's API shape does for a model no entry covers.
    pub protocol: ModelSpec,
    pub models: Vec<CataloguedModel>,
}

/// A vendor catalog is built once and read for the life of the process.
pub(super) type CatalogCell = LazyLock<VendorCatalog>;

pub(crate) const TEXT: &[Capability] = &[Capability::TextGeneration];
pub(crate) const TEXT_VISION_IMAGE: &[Capability] = &[
    Capability::TextGeneration,
    Capability::VisionUnderstanding,
    Capability::ImageGeneration,
];
pub(crate) const TEXT_VISION_MEDIA: &[Capability] = &[
    Capability::TextGeneration,
    Capability::VisionUnderstanding,
    Capability::ImageGeneration,
    Capability::VideoGeneration,
];
pub(crate) const IMAGE: &[Capability] = &[Capability::ImageGeneration];
pub(crate) const VIDEO: &[Capability] = &[Capability::VideoGeneration];
pub(crate) const MEDIA: &[Capability] = &[Capability::ImageGeneration, Capability::VideoGeneration];

/// Converts megabytes as vendors publish them into the byte cap requests are
/// checked against.
pub(super) const fn mib(megabytes: u32) -> u32 {
    megabytes * 1024 * 1024
}

/// The frames the product offers. A model that publishes fewer lists its own.
pub(super) fn all_image_ratios() -> Vec<ImageAspectRatio> {
    ImageAspectRatio::ALL.to_vec()
}

pub(super) fn all_video_ratios() -> Vec<VideoAspectRatio> {
    VideoAspectRatio::ALL.to_vec()
}

pub(super) const TEXT_TO_VIDEO: &[VideoInputMode] = &[VideoInputMode::TextToVideo];
pub(super) const IMAGE_TO_VIDEO: &[VideoInputMode] =
    &[VideoInputMode::TextToVideo, VideoInputMode::ImageToVideo];
/// A model that pins both ends of the clip can also pin one.
pub(super) const KEYFRAMED_VIDEO: &[VideoInputMode] = &[
    VideoInputMode::TextToVideo,
    VideoInputMode::ImageToVideo,
    VideoInputMode::FirstLastFrame,
];
pub(super) const REFERENCED_VIDEO: &[VideoInputMode] = &[
    VideoInputMode::TextToVideo,
    VideoInputMode::ImageToVideo,
    VideoInputMode::FirstLastFrame,
    VideoInputMode::ReferenceImages,
];

pub(super) fn video_spec(
    input_modes: &[VideoInputMode],
    duration: VideoDuration,
    max_reference_images: u8,
    max_bytes_per_image: u32,
) -> VideoModelSpec {
    VideoModelSpec {
        input_modes: input_modes.to_vec(),
        aspect_ratios: all_video_ratios(),
        durations_seconds: duration.offered(),
        max_reference_images,
        max_bytes_per_image,
    }
}

/// A video model whose frame is decided by the picture it is given, so no frame
/// is asked for alongside one.
pub(super) fn video_spec_from_frame(
    input_modes: &[VideoInputMode],
    duration: VideoDuration,
    max_reference_images: u8,
    max_bytes_per_image: u32,
) -> VideoModelSpec {
    VideoModelSpec {
        aspect_ratios: Vec::new(),
        ..video_spec(
            input_modes,
            duration,
            max_reference_images,
            max_bytes_per_image,
        )
    }
}

pub(super) fn spec(provider: ProviderKind, model: &str) -> ModelSpec {
    let vendor = vendor(provider);
    vendor
        .models
        .iter()
        .filter(|entry| covers(entry.pattern, model))
        .max_by_key(|entry| entry.pattern.len())
        .map(|entry| entry.spec.clone())
        .unwrap_or_else(|| {
            let mut protocol = vendor.protocol.clone();
            protocol.capabilities = crate::ai::providers::registry::descriptor(provider)
                .expect("every ProviderKind has a registry descriptor")
                .capabilities
                .to_vec();
            protocol
        })
}

/// Every catalogued model, for the tests that hold the catalog and the adapters
/// to each other.
#[cfg(test)]
pub(crate) fn catalogued() -> impl Iterator<Item = (ProviderKind, &'static str, &'static ModelSpec)>
{
    crate::ai::providers::registry::descriptors()
        .iter()
        .map(|descriptor| descriptor.id)
        .collect::<Vec<_>>()
        .into_iter()
        .flat_map(|provider| {
            vendor(provider)
                .models
                .iter()
                .map(move |entry| (provider, entry.pattern, &entry.spec))
        })
}

fn vendor(provider: ProviderKind) -> &'static VendorCatalog {
    match provider {
        ProviderKind::DashScope | ProviderKind::QianwenAi => alibaba::catalog(),
        ProviderKind::Gemini => google::catalog(),
        ProviderKind::Kling => kling::catalog(),
        ProviderKind::MiniMax => minimax::catalog(),
        ProviderKind::Zhipu => zhipu::catalog(),
        ProviderKind::Hunyuan => tencent::catalog(),
        ProviderKind::Doubao => volcengine::catalog(),
        ProviderKind::OpenAi | ProviderKind::OpenAiCompatible => openai::catalog(),
        ProviderKind::Grok => xai::catalog(),
        ProviderKind::OpenRouter => openrouter::catalog(),
        ProviderKind::SiliconFlow => siliconflow::catalog(),
        ProviderKind::Together => together::catalog(),
        ProviderKind::Baidu => baidu::catalog(),
        ProviderKind::SenseNova => sensenova::catalog(),
        ProviderKind::Anthropic
        | ProviderKind::DeepSeek
        | ProviderKind::Groq
        | ProviderKind::Mistral
        | ProviderKind::StepFun
        | ProviderKind::Moonshot
        | ProviderKind::Ollama
        | ProviderKind::Perplexity
        | ProviderKind::Cohere
        | ProviderKind::Baichuan
        | ProviderKind::Spark
        | ProviderKind::Cerebras
        | ProviderKind::Fireworks
        | ProviderKind::LmStudio => text_and_vision::catalog(),
    }
}

/// An entry covers a model when the identifier is the entry's pattern, or starts
/// with it at a version boundary - which is how vendors suffix snapshots.
fn covers(pattern: &str, model: &str) -> bool {
    match model.strip_prefix(pattern) {
        None => false,
        Some(rest) => rest.is_empty() || rest.starts_with('-') || rest.starts_with('.'),
    }
}
