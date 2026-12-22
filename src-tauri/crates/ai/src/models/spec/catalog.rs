//! Single-source model capability and token-limit catalog populated from verified Knovum Cloud
//! registry snapshots. Unlisted models inherit their provider's protocol capabilities cleanly.

use std::sync::{LazyLock, RwLock};

use serde::Deserialize;

use crate::{
    contracts::{
        ExecutionCapability, ImageAspectRatio, ImageInputMode, ProviderId, VideoAspectRatio,
        VideoInputMode,
    },
    models::{
        profile::ModelProfile,
        spec::{ImageModelSpec, ModelSpec, ModelSpecProvenance, VideoModelSpec},
    },
    registry,
};

/// Wire entry for a model in a verified Knovum Cloud registry snapshot.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotModelSpec {
    pub provider_id: String,
    pub model_pattern: String,
    #[serde(default)]
    pub capabilities: Vec<ExecutionCapability>,
    #[serde(default)]
    pub context_window: Option<u32>,
    #[serde(default)]
    pub max_output_tokens: Option<u32>,
    #[serde(default)]
    pub image_spec: Option<ImageModelSpec>,
    #[serde(default)]
    pub video_spec: Option<VideoModelSpec>,
}

#[derive(Clone, Debug)]
struct CatalogEntry {
    provider_id: String,
    pattern: String,
    spec: ModelSpec,
    profile: Option<ModelProfile>,
}

static STORE: LazyLock<RwLock<Vec<CatalogEntry>>> = LazyLock::new(|| RwLock::new(Vec::new()));

fn validate_model(entry: SnapshotModelSpec) -> Option<CatalogEntry> {
    ProviderId::parse(&entry.provider_id).ok()?;
    let pattern = entry.model_pattern.trim();
    if pattern.is_empty()
        || pattern.len() > 160
        || entry.capabilities.is_empty()
        || entry.capabilities.contains(&ExecutionCapability::Embedding)
    {
        return None;
    }
    let profile = (entry.context_window.is_some() || entry.max_output_tokens.is_some()).then_some(
        ModelProfile {
            max_input_tokens: entry.context_window,
            max_output_tokens: entry.max_output_tokens,
        },
    );
    Some(CatalogEntry {
        provider_id: entry.provider_id,
        pattern: pattern.to_owned(),
        spec: ModelSpec {
            capabilities: entry.capabilities,
            image: entry.image_spec,
            video: entry.video_spec,
            provenance: ModelSpecProvenance::Catalog,
        },
        profile,
    })
}

/// Atomically replaces the active model catalog from a verified snapshot.
pub fn apply_snapshot_models(specs: Vec<SnapshotModelSpec>) -> usize {
    let validated: Vec<CatalogEntry> = specs.into_iter().filter_map(validate_model).collect();
    let count = validated.len();
    let mut guard = STORE
        .write()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    *guard = validated;
    count
}

fn find_entry(provider: &str, model: &str) -> Option<CatalogEntry> {
    STORE
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .iter()
        .filter(|entry| entry.provider_id == provider && covers(&entry.pattern, model))
        .max_by_key(|entry| entry.pattern.len())
        .cloned()
}

pub(super) fn spec(provider: &str, model: &str) -> ModelSpec {
    if let Some(entry) = find_entry(provider, model) {
        return entry.spec;
    }
    let capabilities = registry::capabilities(provider);
    let image = capabilities
        .contains(&ExecutionCapability::ImageGeneration)
        .then(|| ImageModelSpec {
            input_modes: vec![ImageInputMode::TextToImage],
            aspect_ratios: ImageAspectRatio::ALL.to_vec(),
            max_reference_images: 0,
            max_bytes_per_image: 0,
        });
    let video = capabilities
        .contains(&ExecutionCapability::VideoGeneration)
        .then(|| VideoModelSpec {
            input_modes: vec![VideoInputMode::TextToVideo],
            aspect_ratios: VideoAspectRatio::ALL.to_vec(),
            durations_seconds: vec![5, 10],
            max_reference_images: 0,
            max_bytes_per_image: 0,
        });
    ModelSpec {
        capabilities,
        image,
        video,
        provenance: ModelSpecProvenance::Protocol,
    }
}

pub fn profile(provider: &str, model: &str) -> Option<ModelProfile> {
    find_entry(provider, model).and_then(|entry| entry.profile)
}

pub fn catalogued() -> Vec<(String, String, ModelSpec)> {
    STORE
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .iter()
        .map(|entry| {
            (
                entry.provider_id.clone(),
                entry.pattern.clone(),
                entry.spec.clone(),
            )
        })
        .collect()
}

/// An entry covers a model when the identifier is the entry's pattern, or starts
/// with it at a version boundary - which is how vendors suffix snapshots.
fn covers(pattern: &str, model: &str) -> bool {
    match model.strip_prefix(pattern) {
        None => false,
        Some(rest) => rest.is_empty() || rest.starts_with('-') || rest.starts_with('.'),
    }
}
