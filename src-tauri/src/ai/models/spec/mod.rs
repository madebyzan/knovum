//! What a model can be asked to do, and what it accepts while doing it.
//!
//! A capability says a model generates video; it does not say whether that
//! model takes a last frame, how long it can run, or how many references it
//! reads. Those are facts a vendor publishes, so Knovum keeps them in one
//! catalog instead of letting each adapter, each settings page and each caller
//! guess them separately.
//!
//! The catalog is the authority for the models it lists. A model it does not
//! list is served by its provider's API shape, which is a weaker claim, and the
//! spec says which of the two it came from wherever it is shown.

pub(crate) mod catalog;
mod image;
pub mod video;

pub use image::ImageModelSpec;
pub use video::{VideoDuration, VideoModelSpec};

use serde::Serialize;

use crate::ai::contracts::{ExecutionCapability, ModelExecutionTarget, ProviderKind};
use crate::foundation::app_error::AppResult;

/// Where a model's spec came from: `Catalog` is verified against the vendor's
/// published API documentation, while `Protocol` means the model is not in the
/// catalog and only what the provider's API shape accepts is known, which is a
/// weaker claim the product shows as such.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, schemars::JsonSchema, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum ModelSpecProvenance {
    Catalog,
    Protocol,
}

/// One model's execution contract: what it does, and what each thing it does
/// accepts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ModelSpec {
    /// The capabilities this model is documented to have. Adding a model to a
    /// connection starts from these instead of from a guess.
    pub capabilities: Vec<ExecutionCapability>,
    pub image: Option<ImageModelSpec>,
    pub video: Option<VideoModelSpec>,
    pub provenance: ModelSpecProvenance,
}

impl ModelSpec {
    pub(crate) fn catalog(
        capabilities: &'static [ExecutionCapability],
        image: Option<ImageModelSpec>,
        video: Option<VideoModelSpec>,
    ) -> Self {
        Self::new(capabilities, image, video, ModelSpecProvenance::Catalog)
    }

    pub(crate) fn protocol(
        capabilities: &'static [ExecutionCapability],
        image: Option<ImageModelSpec>,
        video: Option<VideoModelSpec>,
    ) -> Self {
        Self::new(capabilities, image, video, ModelSpecProvenance::Protocol)
    }

    fn new(
        capabilities: &'static [ExecutionCapability],
        image: Option<ImageModelSpec>,
        video: Option<VideoModelSpec>,
        provenance: ModelSpecProvenance,
    ) -> Self {
        Self {
            capabilities: capabilities.to_vec(),
            image,
            video,
            provenance,
        }
    }
}

/// The spec of one configured model.
pub fn resolve(provider: ProviderKind, model: &str) -> ModelSpec {
    catalog::spec(provider, model)
}

/// The spec of the model a resolved target names.
pub fn of_target(target: &ModelExecutionTarget) -> AppResult<ModelSpec> {
    Ok(resolve(target.model_provider_kind()?, target.model()))
}

#[cfg(test)]
mod tests;
