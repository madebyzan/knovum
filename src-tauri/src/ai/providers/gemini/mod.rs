mod image;
mod upload;

#[cfg(test)]
mod tests;

pub use image::GeminiImageAdapter;

use crate::ai::contracts::{AiProvider, ImageGenerationCapability};

pub struct GeminiProvider {
    image: GeminiImageAdapter,
}

impl GeminiProvider {
    pub fn new() -> Self {
        Self {
            image: GeminiImageAdapter,
        }
    }
}

impl Default for GeminiProvider {
    fn default() -> Self {
        Self::new()
    }
}

impl AiProvider for GeminiProvider {
    fn as_image_generation(&self) -> Option<&dyn ImageGenerationCapability> {
        Some(&self.image)
    }
}
