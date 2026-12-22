pub mod image;

#[cfg(test)]
mod tests;

pub use image::OpenAiImageAdapter;

use crate::contracts::{AiProvider, ImageGenerationCapability};

pub struct OpenAiProvider {
    image: OpenAiImageAdapter,
}

impl OpenAiProvider {
    pub fn new() -> Self {
        Self {
            image: OpenAiImageAdapter,
        }
    }
}

impl Default for OpenAiProvider {
    fn default() -> Self {
        Self::new()
    }
}

impl AiProvider for OpenAiProvider {
    fn as_image_generation(&self) -> Option<&dyn ImageGenerationCapability> {
        Some(&self.image as &dyn ImageGenerationCapability)
    }
}
