use super::api_root;
use crate::ai::{
    contracts::{ChatModelProtocol, ExecutionCapability, ProviderKind},
    providers::{registry, resolve_provider},
};

#[test]
fn derives_api_root_for_qianwenai_gateways() {
    assert_eq!(
        api_root("https://maas.qianwenaiapi.com/compatible-mode/v1/"),
        "https://maas.qianwenaiapi.com/api/v1"
    );
    assert_eq!(
        api_root("https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1"),
        "https://cn-beijing.maas.qianwenaiapi.com/api/v1"
    );
    assert_eq!(
        api_root("https://token-plan.maas.qianwenaiapi.com/api/v1/"),
        "https://token-plan.maas.qianwenaiapi.com/api/v1"
    );
    assert_eq!(api_root(""), "https://maas.qianwenaiapi.com/api/v1");
}

#[test]
fn qianwenai_descriptor_and_media_adapters_are_registered() {
    assert_eq!(
        ProviderKind::parse("qianwenai"),
        Some(ProviderKind::QianwenAi)
    );
    assert_eq!(ProviderKind::QianwenAi.as_str(), "qianwenai");
    let descriptor = registry::descriptor(ProviderKind::QianwenAi).expect("qianwenai descriptor");
    assert_eq!(descriptor.display_name, "Qianwen AI");
    assert_eq!(
        descriptor.default_base_url,
        "https://maas.qianwenaiapi.com/compatible-mode/v1/"
    );
    assert_eq!(
        descriptor.builtin_agent_protocol,
        Some(ChatModelProtocol::OpenAiChat)
    );
    assert_eq!(
        descriptor.capabilities,
        &[
            ExecutionCapability::TextGeneration,
            ExecutionCapability::VisionUnderstanding,
            ExecutionCapability::ImageGeneration,
            ExecutionCapability::VideoGeneration,
        ]
    );
    let provider = resolve_provider(ProviderKind::QianwenAi);
    assert!(provider.as_image_generation().is_some());
    assert!(provider.as_video_generation().is_some());
}
