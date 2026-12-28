//! Single-source model species, traits, and token-limit catalog populated from verified Knovum Cloud
//! registry snapshots. Unlisted models derive species-consistent defaults from their provider's
//! declared wire protocols.

use std::sync::{Arc, LazyLock, RwLock};

use serde::Deserialize;

use crate::{
    contracts::{
        ChatModelTrait, ImageAspectRatio, ImageInputMode, ModelKind, ProviderId, VideoAspectRatio,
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
    pub kind: ModelKind,
    #[serde(default)]
    pub traits: Vec<ChatModelTrait>,
    #[serde(default)]
    pub context_window_tokens: Option<u32>,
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

static STORE: LazyLock<RwLock<Arc<Vec<CatalogEntry>>>> =
    LazyLock::new(|| RwLock::new(Arc::new(Vec::new())));

fn validate_model(entry: SnapshotModelSpec) -> Option<CatalogEntry> {
    ProviderId::parse(&entry.provider_id).ok()?;
    let pattern = entry.model_pattern.trim();
    if pattern.is_empty() || pattern.len() > 160 {
        return None;
    }
    if entry.kind != ModelKind::Chat && !entry.traits.is_empty() {
        return None;
    }
    let profile = (entry.context_window_tokens.is_some() || entry.max_output_tokens.is_some())
        .then_some(ModelProfile {
            max_input_tokens: entry.context_window_tokens,
            max_output_tokens: entry.max_output_tokens,
        });
    Some(CatalogEntry {
        provider_id: entry.provider_id,
        pattern: pattern.to_owned(),
        spec: ModelSpec {
            kind: entry.kind,
            traits: entry.traits,
            image: (entry.kind == ModelKind::Image)
                .then_some(entry.image_spec)
                .flatten(),
            video: (entry.kind == ModelKind::Video)
                .then_some(entry.video_spec)
                .flatten(),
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
    *guard = Arc::new(validated);
    count
}

fn snapshot() -> Arc<Vec<CatalogEntry>> {
    Arc::clone(
        &STORE
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner),
    )
}

fn find_exact_provider_entry(
    entries: &[CatalogEntry],
    provider: &str,
    model: &str,
) -> Option<CatalogEntry> {
    entries
        .iter()
        .filter(|entry| entry.provider_id == provider && covers(&entry.pattern, model))
        .max_by_key(|entry| entry.pattern.len())
        .cloned()
}

fn find_entry(provider: &str, model: &str) -> Option<CatalogEntry> {
    let entries = snapshot();
    if let Some(exact) = find_exact_provider_entry(&entries, provider, model) {
        return Some(exact);
    }
    // Managed and aggregator gateways (e.g. Knovum Cloud, OpenRouter) namespace model IDs
    // as `<upstream_provider>/<model_id>` (for example `doubao/doubao-seedance-2-5`).
    let (upstream_provider, upstream_model) = model.split_once('/')?;
    if upstream_provider.is_empty() || upstream_model.is_empty() {
        return None;
    }
    find_exact_provider_entry(&entries, upstream_provider, upstream_model)
}

fn default_kind(supported: &[ModelKind]) -> ModelKind {
    if supported.contains(&ModelKind::Chat) {
        ModelKind::Chat
    } else if supported.contains(&ModelKind::Image) {
        ModelKind::Image
    } else if supported.contains(&ModelKind::Video) {
        ModelKind::Video
    } else {
        ModelKind::Chat
    }
}

pub(super) fn spec(provider: &str, model: &str, kind_hint: Option<ModelKind>) -> ModelSpec {
    if let Some(entry) = find_entry(provider, model) {
        return entry.spec;
    }
    let supported = registry::supported_model_kinds(provider);
    let kind = kind_hint.unwrap_or_else(|| default_kind(&supported));
    match kind {
        ModelKind::Chat => ModelSpec {
            kind,
            traits: vec![ChatModelTrait::Tools, ChatModelTrait::Vision],
            image: None,
            video: None,
            provenance: ModelSpecProvenance::Protocol,
        },
        ModelKind::Image => ModelSpec {
            kind,
            traits: Vec::new(),
            image: supported
                .contains(&ModelKind::Image)
                .then(|| ImageModelSpec {
                    input_modes: vec![ImageInputMode::TextToImage],
                    aspect_ratios: ImageAspectRatio::ALL.to_vec(),
                    max_reference_images: 0,
                    max_bytes_per_image: 0,
                }),
            video: None,
            provenance: ModelSpecProvenance::Protocol,
        },
        ModelKind::Video => ModelSpec {
            kind,
            traits: Vec::new(),
            image: None,
            video: supported
                .contains(&ModelKind::Video)
                .then(|| VideoModelSpec {
                    input_modes: vec![VideoInputMode::TextToVideo],
                    aspect_ratios: VideoAspectRatio::ALL.to_vec(),
                    durations_seconds: vec![5, 10],
                    max_reference_images: 0,
                    max_bytes_per_image: 0,
                }),
            provenance: ModelSpecProvenance::Protocol,
        },
    }
}

pub fn profile(provider: &str, model: &str) -> Option<ModelProfile> {
    find_entry(provider, model).and_then(|entry| entry.profile)
}

pub fn catalogued() -> Vec<(String, String, ModelSpec)> {
    snapshot()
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
