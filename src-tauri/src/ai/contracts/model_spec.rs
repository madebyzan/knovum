use serde::{Deserialize, Serialize};

use super::media::{ImageReferenceSupport, VideoTaskInput};

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[serde(rename_all = "kebab-case")]
pub enum ImageInputMode {
    TextToImage,
    ImageToImage,
    MultiReference,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct ImageModelSpec {
    pub input_modes: Vec<ImageInputMode>,
    pub max_reference_images: u8,
    pub max_bytes_per_image: usize,
    pub max_total_reference_bytes: usize,
    /// Empty means the adapter accepts any aspect ratio exposed by the request contract.
    pub aspect_ratios: Vec<String>,
}

impl ImageModelSpec {
    pub fn new(
        input_modes: Vec<ImageInputMode>,
        max_reference_images: u8,
        max_bytes_per_image: usize,
    ) -> Self {
        Self {
            input_modes,
            max_reference_images,
            max_bytes_per_image,
            max_total_reference_bytes: 64 * 1024 * 1024,
            aspect_ratios: Vec::new(),
        }
    }

    pub fn with_aspect_ratios(mut self, aspect_ratios: Vec<String>) -> Self {
        self.aspect_ratios = aspect_ratios;
        self
    }

    pub fn from_reference_support(support: Option<ImageReferenceSupport>) -> Self {
        match support {
            Some(support) => {
                let mut input_modes = vec![
                    ImageInputMode::TextToImage,
                    ImageInputMode::ImageToImage,
                ];
                if support.max_images > 1 {
                    input_modes.push(ImageInputMode::MultiReference);
                }
                Self::new(
                    input_modes,
                    support.max_images,
                    support.max_bytes_per_image,
                )
            }
            None => Self::new(vec![ImageInputMode::TextToImage], 0, 0),
        }
    }

    pub fn validate_input(
        &self,
        input: &super::media::ImageTaskInput,
        aspect_ratio: Option<&str>,
    ) -> Result<(), String> {
        let mode = input.mode();
        let count = input.reference_count();
        if !self.input_modes.contains(&mode) {
            return Err(format!("The selected image model does not support {mode:?}"));
        }
        let valid_count = match mode {
            ImageInputMode::TextToImage => count == 0,
            ImageInputMode::ImageToImage => count == 1,
            ImageInputMode::MultiReference => count > 1,
        };
        if !valid_count || count > usize::from(self.max_reference_images) {
            return Err("The selected image operation exceeds this model's reference-image limit".into());
        }
        if mode == ImageInputMode::TextToImage
            && aspect_ratio.is_none_or(|value| value.trim().is_empty())
        {
            return Err("A text-to-image request needs an aspect ratio".into());
        }
        if mode == ImageInputMode::TextToImage {
            let ratio = aspect_ratio.expect("text-to-image requests require an aspect ratio");
            if !self.aspect_ratios.is_empty()
                && !self.aspect_ratios.iter().any(|supported| supported == ratio)
            {
                return Err(format!(
                    "The selected image model does not support the {ratio} aspect ratio"
                ));
            }
        }
        let total_reference_bytes = input.references().iter().try_fold(
            0usize,
            |total, reference| total.checked_add(reference.png.len()),
        ).ok_or_else(|| "Reference image byte count overflowed".to_owned())?;
        if total_reference_bytes > self.max_total_reference_bytes {
            return Err(format!(
                "Reference images exceed this model's {} byte aggregate limit",
                self.max_total_reference_bytes
            ));
        }
        if input.references().iter().any(|reference| {
            reference.png.is_empty() || reference.width == 0 || reference.height == 0
        }) {
            return Err("Reference images must contain pixels and valid dimensions".into());
        }
        Ok(())
    }
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[serde(rename_all = "kebab-case")]
pub enum VideoInputMode {
    TextToVideo,
    ImageToVideo,
    FirstLastFrame,
    ReferenceImages,
}

impl VideoInputMode {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::TextToVideo => "text-to-video",
            Self::ImageToVideo => "image-to-video",
            Self::FirstLastFrame => "first-last-frame",
            Self::ReferenceImages => "reference-images",
        }
    }
}

/// Constraints belong to the concrete operation, not to the model as a whole.
/// Providers often expose different duration, aspect-ratio and reference limits
/// for text, first-frame and reference-image requests on the same model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct VideoInputModeSpec {
    pub mode: VideoInputMode,
    pub max_reference_images: u8,
    pub supported_durations_seconds: Vec<u8>,
    /// Empty means the output ratio is derived from the input media or the provider
    /// accepts any ratio for this operation.
    pub aspect_ratios: Vec<String>,
}

impl VideoInputModeSpec {
    pub fn new(
        mode: VideoInputMode,
        max_reference_images: u8,
        supported_durations_seconds: Vec<u8>,
        aspect_ratios: Vec<String>,
    ) -> Self {
        Self {
            mode,
            max_reference_images,
            supported_durations_seconds,
            aspect_ratios,
        }
    }

    fn validate_parameters(
        &self,
        reference_count: usize,
        duration_seconds: u8,
        aspect_ratio: &str,
    ) -> Result<(), String> {
        let valid_count = match self.mode {
            VideoInputMode::TextToVideo => reference_count == 0,
            VideoInputMode::ImageToVideo => reference_count == 1,
            VideoInputMode::FirstLastFrame => reference_count == 2,
            VideoInputMode::ReferenceImages => reference_count > 0,
        };
        if !valid_count || reference_count > usize::from(self.max_reference_images) {
            return Err(format!(
                "{:?} is not valid for this model's reference-image limit",
                self.mode
            ));
        }
        if !self.supported_durations_seconds.contains(&duration_seconds) {
            return Err(format!(
                "The selected model does not support a duration of {duration_seconds} seconds for {:?}",
                self.mode
            ));
        }
        if !self.aspect_ratios.is_empty()
            && !self.aspect_ratios.iter().any(|value| value == aspect_ratio)
        {
            return Err(format!(
                "The selected model does not support the {aspect_ratio} aspect ratio for {:?}",
                self.mode
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct VideoModelSpec {
    pub input_modes: Vec<VideoInputModeSpec>,
}

impl VideoModelSpec {
    pub fn new(input_modes: Vec<VideoInputModeSpec>) -> Self {
        Self { input_modes }
    }

    pub fn operation(&self, mode: VideoInputMode) -> Option<&VideoInputModeSpec> {
        self.input_modes.iter().find(|operation| operation.mode == mode)
    }

    pub fn allows(&self, mode: VideoInputMode) -> bool {
        self.operation(mode).is_some()
    }

    pub fn validate_input(
        &self,
        input: &VideoTaskInput,
        duration_seconds: u8,
        aspect_ratio: &str,
    ) -> Result<(), String> {
        self.validate_parameters(
            input.mode(),
            input.reference_count(),
            duration_seconds,
            aspect_ratio,
        )
    }

    pub fn validate_parameters(
        &self,
        mode: VideoInputMode,
        reference_count: usize,
        duration_seconds: u8,
        aspect_ratio: &str,
    ) -> Result<(), String> {
        let operation = self.operation(mode).ok_or_else(|| {
            format!("The selected model does not support {mode:?}")
        })?;
        operation.validate_parameters(reference_count, duration_seconds, aspect_ratio)
    }
}

#[derive(
    Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[serde(rename_all = "camelCase")]
pub struct ModelSpec {
    pub image: Option<ImageModelSpec>,
    pub video: Option<VideoModelSpec>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::contracts::ImageReferenceSupport;

    #[test]
    fn image_modes_follow_the_adapter_reference_contract() {
        assert_eq!(
            ImageModelSpec::from_reference_support(None).input_modes,
            [ImageInputMode::TextToImage]
        );
        let single = ImageModelSpec::from_reference_support(Some(ImageReferenceSupport {
            max_images: 1,
            max_bytes_per_image: 1024,
        }));
        assert_eq!(
            single.input_modes,
            [ImageInputMode::TextToImage, ImageInputMode::ImageToImage]
        );
        let multiple = ImageModelSpec::from_reference_support(Some(ImageReferenceSupport {
            max_images: 3,
            max_bytes_per_image: 2048,
        }));
        assert_eq!(multiple.input_modes.len(), 3);
    }

    #[test]
    fn video_constraints_are_scoped_to_each_input_mode() {
        let spec = VideoModelSpec::new(vec![
            VideoInputModeSpec::new(
                VideoInputMode::TextToVideo,
                0,
                vec![5, 10],
                vec!["16:9".into()],
            ),
            VideoInputModeSpec::new(
                VideoInputMode::ReferenceImages,
                5,
                (2..=15).collect(),
                vec!["16:9".into(), "9:16".into()],
            ),
        ]);

        assert!(spec
            .validate_parameters(VideoInputMode::TextToVideo, 0, 10, "16:9")
            .is_ok());
        assert!(spec
            .validate_parameters(VideoInputMode::TextToVideo, 0, 8, "16:9")
            .is_err());
        assert!(spec
            .validate_parameters(VideoInputMode::ReferenceImages, 5, 8, "9:16")
            .is_ok());
        assert!(spec
            .validate_parameters(VideoInputMode::ReferenceImages, 6, 8, "9:16")
            .is_err());
        assert!(spec
            .validate_parameters(VideoInputMode::ReferenceImages, 1, 8, "4:3")
            .is_err());
    }

    #[test]
    fn video_input_validation_uses_the_selected_operation() {
        let spec = VideoModelSpec::new(vec![VideoInputModeSpec::new(
            VideoInputMode::FirstLastFrame,
            2,
            vec![5, 10],
            Vec::new(),
        )]);
        let frames = VideoTaskInput::FirstLastFrame {
            first_frame: "first.png".into(),
            last_frame: "last.png".into(),
        };
        assert!(spec.validate_input(&frames, 5, "9:16").is_ok());
        assert!(spec.validate_input(&frames, 8, "9:16").is_err());

        let text = VideoTaskInput::TextToVideo;
        assert!(spec.validate_input(&text, 5, "16:9").is_err());
    }
}
