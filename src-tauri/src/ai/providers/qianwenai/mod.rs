mod image;
mod image_task;
mod video;

pub use image::QianwenAiImageAdapter;
pub use video::QianwenAiVideoAdapter;

use crate::ai::contracts::{AiProvider, ImageGenerationCapability, VideoGenerationCapability};

const DEFAULT_API_ROOT: &str = "https://maas.qianwenaiapi.com/api/v1";

pub struct QianwenAiProvider {
    image: QianwenAiImageAdapter,
    video: QianwenAiVideoAdapter,
}

impl QianwenAiProvider {
    pub fn new() -> Self {
        Self {
            image: QianwenAiImageAdapter,
            video: QianwenAiVideoAdapter,
        }
    }
}

impl Default for QianwenAiProvider {
    fn default() -> Self {
        Self::new()
    }
}

impl AiProvider for QianwenAiProvider {
    fn as_image_generation(&self) -> Option<&dyn ImageGenerationCapability> {
        Some(&self.image)
    }

    fn as_video_generation(&self) -> Option<&dyn VideoGenerationCapability> {
        Some(&self.video)
    }
}

/// Derives the Qianwen AI native AIGC API root (`.../api/v1`) from either an
/// OpenAI-compatible chat base URL (`.../compatible-mode/v1`) or an API root.
pub(super) fn api_root(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return DEFAULT_API_ROOT.to_owned();
    }
    let origin = trimmed
        .strip_suffix("/compatible-mode/v1")
        .or_else(|| trimmed.strip_suffix("/api/v1"))
        .unwrap_or(trimmed);
    format!("{origin}/api/v1")
}

#[cfg(test)]
#[path = "tests/provider.rs"]
mod tests;
