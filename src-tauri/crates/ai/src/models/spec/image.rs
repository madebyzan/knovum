use serde::{Deserialize, Serialize};

use crate::contracts::{ImageAspectRatio, ImageInputMode};

/// What one image model accepts, and how much of it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ImageModelSpec {
    /// Derived from the reference budget, so a spec can never promise a mode its
    /// own limits refuse.
    pub input_modes: Vec<ImageInputMode>,
    /// The frames the model honours. Empty when the API takes the frame from the
    /// picture it is given instead of from a requested ratio.
    pub aspect_ratios: Vec<ImageAspectRatio>,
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
    pub qualities: Option<Vec<String>>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_quality: Option<String>,
}

impl ImageModelSpec {
    /// A model that takes a prompt only.
    pub fn prompt_only(aspect_ratios: Vec<ImageAspectRatio>) -> Self {
        Self {
            input_modes: vec![ImageInputMode::TextToImage],
            aspect_ratios,
            max_reference_images: 0,
            max_bytes_per_image: 0,
            resolutions: None,
            default_resolution: None,
            qualities: None,
            default_quality: None,
        }
    }

    /// A model that also reads reference pictures. Its modes follow from how
    /// many it reads: one makes it image-to-image, more makes it
    /// multi-reference, and neither is reachable beyond that count.
    pub fn with_references(
        max_reference_images: u8,
        max_bytes_per_image: u32,
        aspect_ratios: Vec<ImageAspectRatio>,
    ) -> Self {
        let mut input_modes = vec![ImageInputMode::TextToImage];
        if max_reference_images >= 1 {
            input_modes.push(ImageInputMode::ImageToImage);
        }
        if max_reference_images >= 2 {
            input_modes.push(ImageInputMode::MultiReference);
        }
        Self {
            input_modes,
            aspect_ratios,
            max_reference_images,
            max_bytes_per_image,
            resolutions: None,
            default_resolution: None,
            qualities: None,
            default_quality: None,
        }
    }

    /// A model whose API only answers with a picture attached, so a prompt alone
    /// is not a request it can be given.
    pub fn reference_required(
        max_reference_images: u8,
        max_bytes_per_image: u32,
        aspect_ratios: Vec<ImageAspectRatio>,
    ) -> Self {
        let mut spec =
            Self::with_references(max_reference_images, max_bytes_per_image, aspect_ratios);
        spec.input_modes
            .retain(|mode| *mode != ImageInputMode::TextToImage);
        spec
    }

    pub fn supports(&self, mode: ImageInputMode) -> bool {
        self.input_modes.contains(&mode)
    }
}
