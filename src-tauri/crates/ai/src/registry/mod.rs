//! Single-source AI provider registry populated exclusively from verified Knovum Cloud snapshots.
//!
//! Zero vendor-ID hardcoding: every provider's capabilities, endpoints, chat wire protocol, media
//! wire protocol, image reference wire shape, and local flag are declared by Knovum Cloud.

mod drivers;

use std::sync::{LazyLock, RwLock};

use genai::adapter::AdapterKind;
use serde::{Deserialize, Serialize};

use crate::contracts::{ChatModelProtocol, ExecutionCapability, ProviderId};

pub use drivers::{AuthScheme, ListingScheme, MediaDriver, ReferenceApi};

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
    pub default_base_url: String,
    pub endpoint_presets: Vec<ProviderEndpointPreset>,
    pub capabilities: Vec<ExecutionCapability>,
    pub chat_protocol: Option<ChatModelProtocol>,
    pub is_local: bool,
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
    pub chat_protocol: Option<ChatModelProtocol>,
    #[serde(default)]
    pub media_protocol: Option<MediaDriver>,
    #[serde(default)]
    pub image_reference_protocol: Option<ReferenceApi>,
    pub default_base_url: String,
    #[serde(default)]
    pub endpoint_presets: Vec<ProviderEndpointPreset>,
    #[serde(default)]
    pub capabilities: Vec<ExecutionCapability>,
    #[serde(default = "default_true")]
    pub supports_model_listing: bool,
    #[serde(default)]
    pub is_local: bool,
    #[serde(default)]
    pub sort_order: i32,
}

fn default_true() -> bool {
    true
}

#[derive(Clone, Debug)]
struct ProviderEntry {
    descriptor: ProviderDescriptor,
    media_protocol: Option<MediaDriver>,
    image_reference_protocol: Option<ReferenceApi>,
    sort_order: i32,
}

static STORE: LazyLock<RwLock<Vec<ProviderEntry>>> = LazyLock::new(|| RwLock::new(Vec::new()));

fn is_allowed_provider_url(raw: &str, is_local: bool) -> bool {
    let Ok(parsed) = reqwest::Url::parse(raw) else {
        return false;
    };
    match parsed.scheme() {
        "https" => true,
        "http" if is_local => match parsed.host() {
            Some(url::Host::Domain(host)) => host.eq_ignore_ascii_case("localhost"),
            Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
            Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
            None => false,
        },
        _ => false,
    }
}

fn validate_provider(spec: SnapshotProviderSpec) -> Option<ProviderEntry> {
    let id = ProviderId::parse(&spec.id).ok()?;
    let url_ok = spec.default_base_url.is_empty()
        || is_allowed_provider_url(&spec.default_base_url, spec.is_local);
    if spec.display_name.trim().is_empty()
        || !url_ok
        || spec.capabilities.is_empty()
        || spec.capabilities.contains(&ExecutionCapability::Embedding)
    {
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
            default_base_url: spec.default_base_url,
            endpoint_presets,
            capabilities: spec.capabilities,
            chat_protocol: spec.chat_protocol,
            is_local: spec.is_local,
            supports_model_listing: spec.supports_model_listing,
        },
        media_protocol: spec.media_protocol,
        image_reference_protocol: spec.image_reference_protocol,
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
    *guard = validated;
    count
}

fn find_entry(provider_id: &str) -> Option<ProviderEntry> {
    STORE
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .iter()
        .find(|entry| entry.descriptor.id.as_str() == provider_id)
        .cloned()
}

fn entry_or_compat(provider_id: &str) -> Option<ProviderEntry> {
    find_entry(provider_id).or_else(|| find_entry("openai-compatible"))
}

pub fn descriptors() -> Vec<ProviderDescriptor> {
    STORE
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .iter()
        .map(|entry| entry.descriptor.clone())
        .collect()
}

pub fn descriptor(provider_id: &str) -> Option<ProviderDescriptor> {
    find_entry(provider_id).map(|entry| entry.descriptor)
}

pub fn capabilities(provider_id: &str) -> Vec<ExecutionCapability> {
    entry_or_compat(provider_id)
        .map(|entry| entry.descriptor.capabilities)
        .unwrap_or_else(|| {
            vec![
                ExecutionCapability::TextGeneration,
                ExecutionCapability::ToolCalling,
                ExecutionCapability::VisionUnderstanding,
            ]
        })
}

pub fn chat_protocol(provider_id: &str) -> Option<ChatModelProtocol> {
    match entry_or_compat(provider_id) {
        Some(entry) => entry.descriptor.chat_protocol,
        None => Some(ChatModelProtocol::OpenAiChat),
    }
}

pub fn media_driver(provider_id: &str) -> MediaDriver {
    if let Some(entry) = entry_or_compat(provider_id) {
        if let Some(driver) = entry.media_protocol {
            return driver;
        }
        return if entry
            .descriptor
            .capabilities
            .contains(&ExecutionCapability::ImageGeneration)
        {
            MediaDriver::OpenAi
        } else {
            MediaDriver::None
        };
    }
    MediaDriver::None
}

pub fn reference_api(provider_id: &str) -> Option<ReferenceApi> {
    entry_or_compat(provider_id).and_then(|entry| entry.image_reference_protocol)
}

pub fn genai_adapter(provider_id: &str) -> Option<AdapterKind> {
    drivers::adapter_for_protocol(chat_protocol(provider_id))
}

pub fn is_local(provider_id: &str) -> bool {
    find_entry(provider_id).is_some_and(|entry| entry.descriptor.is_local)
}

pub fn listing_profile(provider_id: &str) -> ProviderListingProfile {
    let entry = entry_or_compat(provider_id);
    let display_name = entry
        .as_ref()
        .map(|item| item.descriptor.display_name.clone())
        .unwrap_or_else(|| provider_id.to_owned());
    let protocol = entry
        .as_ref()
        .map(|item| item.descriptor.chat_protocol)
        .unwrap_or(Some(ChatModelProtocol::OpenAiChat));
    let is_local = entry.as_ref().is_some_and(|item| item.descriptor.is_local);
    let supports_listing = entry
        .as_ref()
        .is_none_or(|item| item.descriptor.supports_model_listing);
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
