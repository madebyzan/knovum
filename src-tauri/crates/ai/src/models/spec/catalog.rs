//! Single-source model species, traits, and token-limit catalog populated from verified Knovum Cloud
//! registry snapshots. Unlisted models derive species-consistent defaults from their provider's
//! declared wire protocols.

use std::sync::{Arc, LazyLock, RwLock};

use serde::Deserialize;

use crate::{
    contracts::{
        ImageAspectRatio, ImageInputMode, ModelKind, ProviderId, TextModelTrait, VideoAspectRatio,
        VideoInputMode,
    },
    models::{
        profile::ModelProfile,
        spec::{
            ImageModelSpec, MediaPricingTier, ModelCreditPricing, ModelSpec, ModelSpecProvenance,
            VideoModelSpec,
        },
    },
    registry,
};

/// Wire entry for a model in a verified Knovum Cloud registry snapshot.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotModelSpec {
    #[serde(default)]
    pub id: String,
    pub provider_id: String,
    pub model_pattern: String,
    #[serde(default)]
    pub kind: ModelKind,
    #[serde(default)]
    pub traits: Vec<TextModelTrait>,
    #[serde(default)]
    pub context_window_tokens: Option<u32>,
    #[serde(default)]
    pub max_output_tokens: Option<u32>,
    #[serde(default)]
    pub image_spec: Option<ImageModelSpec>,
    #[serde(default)]
    pub video_spec: Option<VideoModelSpec>,
    #[serde(default, rename = "creditCostInputPer1M")]
    pub credit_cost_input_per_1m: u32,
    #[serde(default, rename = "creditCostOutputPer1M")]
    pub credit_cost_output_per_1m: u32,
    #[serde(default)]
    pub credit_cost_per_request: u32,
    #[serde(default)]
    pub pricing_tiers: Vec<MediaPricingTier>,
}

#[derive(Clone, Debug)]
struct CatalogEntry {
    id: String,
    provider_id: String,
    pattern: String,
    spec: ModelSpec,
    pricing: Option<ModelCreditPricing>,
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
    if entry.kind != ModelKind::Text && !entry.traits.is_empty() {
        return None;
    }
    let profile = (entry.context_window_tokens.is_some() || entry.max_output_tokens.is_some())
        .then_some(ModelProfile {
            max_input_tokens: entry.context_window_tokens,
            max_output_tokens: entry.max_output_tokens,
        });
    let pricing_candidate = ModelCreditPricing {
        credit_cost_input_per_1m: entry.credit_cost_input_per_1m,
        credit_cost_output_per_1m: entry.credit_cost_output_per_1m,
        credit_cost_per_request: entry.credit_cost_per_request,
        pricing_tiers: entry
            .pricing_tiers
            .into_iter()
            .filter(|tier| tier.credit_cost > 0)
            .collect(),
    };
    let pricing = pricing_candidate.has_rates().then_some(pricing_candidate);
    Some(CatalogEntry {
        id: entry.id.trim().to_owned(),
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
            pricing: None,
            provenance: ModelSpecProvenance::Catalog,
        },
        pricing,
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

fn find_exact_provider_entry<'a>(
    entries: &'a [CatalogEntry],
    provider: &str,
    model: &str,
) -> Option<&'a CatalogEntry> {
    entries
        .iter()
        .filter(|entry| entry.provider_id == provider && covers(&entry.pattern, model))
        .max_by_key(|entry| entry.pattern.len())
}

fn find_entry_ref<'a>(
    entries: &'a [CatalogEntry],
    provider: &str,
    model: &str,
) -> Option<&'a CatalogEntry> {
    if let Some(exact) = find_exact_provider_entry(entries, provider, model) {
        return Some(exact);
    }
    // Canonical catalog ID lookup: managed gateways (Knovum Cloud) expose models by their
    // canonical `registry_models.id` (e.g. `doubao/doubao-seedance-2-5`), whose upstream
    // `model_pattern` (e.g. `dreamina-seedance-2-5-260628`) may differ from the catalog slug.
    if let Some(by_id) = entries
        .iter()
        .find(|entry| !entry.id.is_empty() && entry.id.eq_ignore_ascii_case(model))
    {
        return Some(by_id);
    }
    // Fallback for namespaced `<upstream_provider>/<model_pattern>` identifiers when the
    // canonical catalog ID was omitted (e.g. unit fixtures or custom aliases).
    let (upstream_provider, upstream_model) = model.split_once('/')?;
    if upstream_provider.is_empty() || upstream_model.is_empty() {
        return None;
    }
    find_exact_provider_entry(entries, upstream_provider, upstream_model)
}

fn default_kind(supported: &[ModelKind]) -> ModelKind {
    if supported.contains(&ModelKind::Text) {
        ModelKind::Text
    } else if supported.contains(&ModelKind::Image) {
        ModelKind::Image
    } else if supported.contains(&ModelKind::Video) {
        ModelKind::Video
    } else {
        ModelKind::Text
    }
}

pub(super) fn spec(provider: &str, model: &str, kind_hint: Option<ModelKind>) -> ModelSpec {
    let entries = snapshot();
    if let Some(entry) = find_entry_ref(&entries, provider, model) {
        let mut resolved = entry.spec.clone();
        // Architectural boundary: Knovum Cloud credit pricing is attached exclusively to
        // managed cloud providers (`registry::is_managed`), never to user BYOK providers.
        if registry::is_managed(provider) {
            resolved.pricing = entry.pricing.clone();
        }
        return resolved;
    }
    let supported = registry::supported_model_kinds(provider);
    let kind = kind_hint.unwrap_or_else(|| default_kind(&supported));
    match kind {
        ModelKind::Text => ModelSpec {
            kind,
            traits: vec![TextModelTrait::Tools, TextModelTrait::Vision],
            image: None,
            video: None,
            pricing: None,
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
                    resolutions: None,
                    default_resolution: None,
                    qualities: None,
                    default_quality: None,
                }),
            video: None,
            pricing: None,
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
                    resolutions: None,
                    default_resolution: None,
                    audio_mode: None,
                    default_audio: None,
                }),
            pricing: None,
            provenance: ModelSpecProvenance::Protocol,
        },
    }
}

pub fn profile(provider: &str, model: &str) -> Option<ModelProfile> {
    let entries = snapshot();
    find_entry_ref(&entries, provider, model).and_then(|entry| entry.profile)
}

/// An entry covers a model when the identifier is the entry's pattern, or starts
/// with it at a version boundary - which is how vendors suffix snapshots.
fn covers(pattern: &str, model: &str) -> bool {
    let Some(prefix) = model.get(..pattern.len()) else {
        return false;
    };
    if !prefix.eq_ignore_ascii_case(pattern) {
        return false;
    }
    let rest = &model[pattern.len()..];
    rest.is_empty() || rest.starts_with('-') || rest.starts_with('.')
}
