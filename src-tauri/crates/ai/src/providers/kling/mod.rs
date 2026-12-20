mod auth;
mod image;
mod image_task;
mod video;
mod video_task;

pub use image::KlingImageAdapter;
pub use video::KlingVideoAdapter;

use crate::contracts::{
    AiProvider, ImageGenerationCapability, MediaReference, VideoGenerationCapability,
};
use knovum_foundation_core::app_error::{AppError, AppResult};

pub struct KlingProvider {
    image: KlingImageAdapter,
    video: KlingVideoAdapter,
}

impl KlingProvider {
    pub fn new() -> Self {
        Self {
            image: KlingImageAdapter,
            video: KlingVideoAdapter,
        }
    }
}

impl Default for KlingProvider {
    fn default() -> Self {
        Self::new()
    }
}

impl AiProvider for KlingProvider {
    fn as_image_generation(&self) -> Option<&dyn ImageGenerationCapability> {
        Some(&self.image)
    }

    fn as_video_generation(&self) -> Option<&dyn VideoGenerationCapability> {
        Some(&self.video)
    }
}

/// Which `/v1` paths accept this identifier.
///
/// The legacy video and image endpoints each publish their own `model_name`
/// enum: the omni generation is accepted by `omni-video` and `omni-image` only,
/// and everything else by `text2video`, `image2video` and `images/generations`.
/// Sending an identifier to the other path is a vendor error, so the family
/// selects the path. It names no limit the catalog owns — what a model can be
/// asked to do stays in `ai::models::spec::catalog::kling`.
fn omni_family(model: &str) -> bool {
    model.ends_with("-omni") || model.ends_with("-o1")
}

/// The value of a Kling picture field: a URL it fetches, or raw Base64.
///
/// Every picture field on these endpoints documents both forms, and each one
/// calls a `data:` prefix incorrect, so an inline reference contributes the
/// payload that follows `;base64,` rather than the URI.
fn picture_value(reference: &MediaReference) -> AppResult<&str> {
    match reference {
        MediaReference::PublicUrl { url } => Ok(url),
        MediaReference::DataUri { .. } => reference.base64_payload().ok_or_else(|| {
            AppError::invalid("Kling takes raw Base64 picture data, and this reference has none")
        }),
    }
}
