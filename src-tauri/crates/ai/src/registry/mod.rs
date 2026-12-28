//! Single-source AI provider registry populated exclusively from verified Knovum Cloud snapshots.
//!
//! Zero vendor-ID, brand-asset, or capability hardcoding: a provider's logo, wire protocols,
//! endpoint presets, and supported model species (`text` / `image` / `video`) are declared
//! centrally by Knovum Cloud.

mod drivers;

use std::sync::{Arc, LazyLock, RwLock};

use genai::adapter::AdapterKind;
use serde::{Deserialize, Serialize};

use crate::contracts::{TextModelProtocol, ModelKind, ProviderId};

pub use drivers::{AuthScheme, ImageProtocol, ListingScheme, VideoProtocol};

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ProviderEndpointPreset {
    pub id: String,
    pub label: String,
    pub base_url: String,
}

#[derive(Clone, Debug, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ProviderDescriptor {
    pub id: ProviderId,
    pub display_name: String,
    pub logo_url: Option<String>,
    pub logo_monochrome: bool,
    pub default_base_url: String,
    pub endpoint_presets: Vec<ProviderEndpointPreset>,
    pub supported_model_kinds: Vec<ModelKind>,
    pub text_protocol: Option<TextModelProtocol>,
    pub is_local: bool,
    pub is_managed: bool,
    pub supports_model_listing: bool,
}

#[derive(Clone, Debug)]
pub struct ProviderListingProfile {
    pub display_name: String,
    pub auth_scheme: AuthScheme,
    pub listing_scheme: ListingScheme,
    pub is_local: bool,
}

/// Wire entry for a provider in a verified Knovum Cloud registry snapshot.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotProviderSpec {
    pub id: String,
    pub display_name: String,
    #[serde(default)]
    pub logo_url: Option<String>,
    #[serde(default)]
    pub logo_monochrome: bool,
    #[serde(default)]
    pub text_protocol: Option<TextModelProtocol>,
    #[serde(default)]
    pub image_protocol: Option<ImageProtocol>,
    #[serde(default)]
    pub video_protocol: Option<VideoProtocol>,
    #[serde(default)]
    pub supported_model_kinds: Vec<ModelKind>,
    pub default_base_url: String,
    #[serde(default)]
    pub endpoint_presets: Vec<ProviderEndpointPreset>,
    #[serde(default = "default_true")]
    pub supports_model_listing: bool,
    #[serde(default)]
    pub is_local: bool,
    #[serde(default)]
    pub is_managed: bool,
    #[serde(default)]
    pub sort_order: i32,
}

fn default_true() -> bool {
    true
}

#[derive(Clone, Debug)]
struct ProviderEntry {
    descriptor: ProviderDescriptor,
    image_protocol: Option<ImageProtocol>,
    video_protocol: Option<VideoProtocol>,
    sort_order: i32,
}

static STORE: LazyLock<RwLock<Arc<Vec<ProviderEntry>>>> =
    LazyLock::new(|| RwLock::new(Arc::new(Vec::new())));

fn is_allowed_https_url(raw: &str) -> bool {
    reqwest::Url::parse(raw).is_ok_and(|parsed| parsed.scheme() == "https")
}

fn is_allowed_provider_url(raw: &str, is_local: bool) -> bool {
    let Ok(parsed) = reqwest::Url::parse(raw) else {
        return false;
    };
    match parsed.scheme() {
        "https" => true,
        "http" if is_local => crate::contracts::provider::is_loopback_url(&parsed),
        _ => false,
    }
}

fn validate_provider(spec: SnapshotProviderSpec) -> Option<ProviderEntry> {
    if spec.is_local && spec.is_managed {
        return None;
    }
    if spec.is_managed && spec.default_base_url.trim().is_empty() {
        return None;
    }
    let id = ProviderId::parse(&spec.id).ok()?;
    let url_ok = spec.default_base_url.is_empty()
        || is_allowed_provider_url(&spec.default_base_url, spec.is_local);
    let logo_url = match spec.logo_url {
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else if is_allowed_https_url(trimmed) {
                Some(trimmed.to_owned())
            } else {
                return None;
            }
        }
        None => None,
    };
    let mut supported_model_kinds = Vec::new();
    for kind in spec.supported_model_kinds {
        if supported_model_kinds.contains(&kind) {
            continue;
        }
        let protocol_matches = match kind {
            ModelKind::Text => spec.text_protocol.is_some(),
            ModelKind::Image => spec.image_protocol.is_some(),
            ModelKind::Video => spec.video_protocol.is_some(),
        };
        if !protocol_matches {
            return None;
        }
        supported_model_kinds.push(kind);
    }
    if spec.display_name.trim().is_empty() || !url_ok || supported_model_kinds.is_empty() {
        return None;
    }
    let endpoint_presets: Vec<ProviderEndpointPreset> = spec
        .endpoint_presets
        .into_iter()
        .filter(|preset| {
            !preset.id.trim().is_empty()
                && !preset.label.trim().is_empty()
                && is_allowed_provider_url(&preset.base_url, spec.is_local)
        })
        .collect();
    Some(ProviderEntry {
        descriptor: ProviderDescriptor {
            id,
            display_name: spec.display_name,
            logo_url,
            logo_monochrome: spec.logo_monochrome,
            default_base_url: spec.default_base_url,
            endpoint_presets,
            supported_model_kinds,
            text_protocol: spec.text_protocol,
            is_local: spec.is_local,
            is_managed: spec.is_managed,
            supports_model_listing: spec.supports_model_listing,
        },
        image_protocol: spec.image_protocol,
        video_protocol: spec.video_protocol,
        sort_order: spec.sort_order,
    })
}

/// Atomically replaces the active provider catalog from a verified snapshot.
pub fn apply_snapshot_providers(specs: Vec<SnapshotProviderSpec>) -> usize {
    let mut validated: Vec<ProviderEntry> =
        specs.into_iter().filter_map(validate_provider).collect();
    validated.sort_by_key(|entry| entry.sort_order);
    let count = validated.len();
    let mut guard = STORE
        .write()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    *guard = Arc::new(validated);
    count
}

fn snapshot() -> Arc<Vec<ProviderEntry>> {
    Arc::clone(
        &STORE
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner),
    )
}

fn find_entry(provider_id: &str) -> Option<ProviderEntry> {
    snapshot()
        .iter()
        .find(|entry| entry.descriptor.id.as_str() == provider_id)
        .cloned()
}

pub fn descriptors() -> Vec<ProviderDescriptor> {
    snapshot()
        .iter()
        .map(|entry| entry.descriptor.clone())
        .collect()
}

pub fn descriptor(provider_id: &str) -> Option<ProviderDescriptor> {
    find_entry(provider_id).map(|entry| entry.descriptor)
}

pub fn declared_model_kinds(provider_id: &str) -> Option<Vec<ModelKind>> {
    find_entry(provider_id).map(|entry| entry.descriptor.supported_model_kinds)
}

pub fn supported_model_kinds(provider_id: &str) -> Vec<ModelKind> {
    declared_model_kinds(provider_id).unwrap_or_else(|| vec![ModelKind::Text])
}

pub fn text_protocol(provider_id: &str) -> Option<TextModelProtocol> {
    find_entry(provider_id).and_then(|entry| entry.descriptor.text_protocol)
}

pub fn image_protocol(provider_id: &str) -> Option<ImageProtocol> {
    find_entry(provider_id).and_then(|entry| entry.image_protocol)
}

pub fn video_protocol(provider_id: &str) -> Option<VideoProtocol> {
    find_entry(provider_id).and_then(|entry| entry.video_protocol)
}

pub fn genai_adapter(provider_id: &str) -> Option<AdapterKind> {
    drivers::adapter_for_protocol(text_protocol(provider_id))
}

pub fn is_local(provider_id: &str) -> bool {
    find_entry(provider_id).is_some_and(|entry| entry.descriptor.is_local)
}

pub fn is_managed(provider_id: &str) -> bool {
    find_entry(provider_id).is_some_and(|entry| entry.descriptor.is_managed)
}

pub fn supports_model_listing(provider_id: &str) -> bool {
    find_entry(provider_id).is_some_and(|entry| entry.descriptor.supports_model_listing)
}

pub fn listing_profile(provider_id: &str) -> ProviderListingProfile {
    let entry = find_entry(provider_id);
    let display_name = entry
        .as_ref()
        .map(|item| item.descriptor.display_name.clone())
        .unwrap_or_else(|| provider_id.to_owned());
    let protocol = entry
        .as_ref()
        .and_then(|item| item.descriptor.text_protocol);
    let is_local = entry.as_ref().is_some_and(|item| item.descriptor.is_local);
    let supports_listing = entry
        .as_ref()
        .is_some_and(|item| item.descriptor.supports_model_listing);
    ProviderListingProfile {
        display_name,
        auth_scheme: drivers::auth_for_protocol(protocol, is_local),
        listing_scheme: drivers::listing_for_protocol(protocol, supports_listing),
        is_local,
    }
}

#[cfg(test)]
#[path = "tests/mod.rs"]
mod tests;
