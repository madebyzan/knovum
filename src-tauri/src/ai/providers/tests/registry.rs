use std::collections::HashSet;

use super::descriptors;
use crate::ai::{
    contracts::ExecutionCapability, model_turn::genai_adapter, providers::resolve_provider,
    transport::validate_endpoint,
};

#[test]
fn every_declared_provider_capability_matches_its_implemented_adapters() {
    for provider in descriptors() {
        let adapter = resolve_provider(provider.id);
        let has_text = provider
            .capabilities
            .contains(&ExecutionCapability::TextGeneration);
        let has_vision = provider
            .capabilities
            .contains(&ExecutionCapability::VisionUnderstanding);
        let has_image = provider
            .capabilities
            .contains(&ExecutionCapability::ImageGeneration);
        let has_video = provider
            .capabilities
            .contains(&ExecutionCapability::VideoGeneration);

        if has_text || has_vision {
            assert!(
                genai_adapter(provider.id).is_some(),
                "{} declares text/vision without a ModelTurn adapter",
                provider.id
            );
        }
        if has_image {
            assert!(
                adapter.as_image_generation().is_some(),
                "{} declares image-generation without an image adapter",
                provider.id
            );
        }
        if has_video {
            assert!(
                adapter.as_video_generation().is_some(),
                "{} declares video-generation without a video adapter",
                provider.id
            );
        }
    }
}

#[test]
fn every_endpoint_preset_is_valid_unique_and_consistent_with_default_base_url() {
    for provider in descriptors() {
        if provider.endpoint_presets.is_empty() {
            continue;
        }
        assert_eq!(
            provider.endpoint_presets[0].base_url, provider.default_base_url,
            "{} first endpoint preset should match default_base_url",
            provider.id
        );
        let mut ids = HashSet::new();
        let mut urls = HashSet::new();
        for preset in provider.endpoint_presets {
            assert!(!preset.id.is_empty());
            assert!(!preset.label.is_empty());
            assert!(
                ids.insert(preset.id),
                "{} has duplicate preset id {}",
                provider.id,
                preset.id
            );
            assert!(
                urls.insert(preset.base_url),
                "{} has duplicate preset URL {}",
                provider.id,
                preset.base_url
            );
            validate_endpoint(preset.base_url).unwrap_or_else(|e| {
                panic!("{} preset {} invalid URL: {e}", provider.id, preset.id)
            });
        }
    }
}
