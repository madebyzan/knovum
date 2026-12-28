//! What a model can be asked to do, and what it accepts while doing it.

pub mod catalog;
mod image;
pub mod pricing;
pub mod video;

pub use image::ImageModelSpec;
pub use pricing::{MediaBillingUnit, MediaPricingTier, ModelCreditPricing};
pub use video::{VideoDuration, VideoModelSpec};

use serde::Serialize;

use crate::contracts::{TextModelTrait, ModelExecutionTarget, ModelKind};
use knovum_foundation::app_error::AppResult;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, schemars::JsonSchema, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum ModelSpecProvenance {
    Catalog,
    Protocol,
}

/// One model's execution contract: its mutually exclusive species (`kind`), text traits,
/// media limits, and (exclusively for managed `knovum_cloud` models) retail credit pricing.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ModelSpec {
    pub kind: ModelKind,
    pub traits: Vec<TextModelTrait>,
    pub image: Option<ImageModelSpec>,
    pub video: Option<VideoModelSpec>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pricing: Option<ModelCreditPricing>,
    pub provenance: ModelSpecProvenance,
}

impl ModelSpec {
    pub fn catalog(
        kind: ModelKind,
        traits: &'static [TextModelTrait],
        image: Option<ImageModelSpec>,
        video: Option<VideoModelSpec>,
    ) -> Self {
        Self {
            kind,
            traits: traits.to_vec(),
            image,
            video,
            pricing: None,
            provenance: ModelSpecProvenance::Catalog,
        }
    }

    pub fn protocol(
        kind: ModelKind,
        traits: &'static [TextModelTrait],
        image: Option<ImageModelSpec>,
        video: Option<VideoModelSpec>,
    ) -> Self {
        Self {
            kind,
            traits: traits.to_vec(),
            image,
            video,
            pricing: None,
            provenance: ModelSpecProvenance::Protocol,
        }
    }
}

/// The spec of one configured model.
pub fn resolve(provider: &str, model: &str) -> ModelSpec {
    catalog::spec(provider, model, None)
}

/// The spec of a model with a known mutually exclusive `ModelKind`.
pub fn resolve_for_kind(provider: &str, model: &str, kind: ModelKind) -> ModelSpec {
    catalog::spec(provider, model, Some(kind))
}

/// The spec of the model a resolved target names.
pub fn of_target(target: &ModelExecutionTarget) -> AppResult<ModelSpec> {
    Ok(resolve_for_kind(
        target.provider(),
        target.model(),
        target.kind,
    ))
}

#[cfg(test)]
mod tests;
