use super::{
    apply_snapshot_providers, descriptor, descriptors, ProviderEndpointPreset, SnapshotProviderSpec,
};
use crate::{
    contracts::{ChatModelProtocol, ExecutionCapability},
    model_turn::genai_adapter,
    providers::resolve_provider,
};

#[test]
fn applies_verified_providers_and_maps_drivers_cleanly() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let applied = apply_snapshot_providers(vec![
        SnapshotProviderSpec {
            id: "openai".to_owned(),
            display_name: "OpenAI".to_owned(),
            chat_protocol: Some(ChatModelProtocol::OpenAiResponses),
            media_protocol: Some(super::MediaDriver::OpenAi),
            image_reference_protocol: None,
            default_base_url: "https://api.openai.com/v1/".to_owned(),
            endpoint_presets: Vec::new(),
            capabilities: vec![
                ExecutionCapability::TextGeneration,
                ExecutionCapability::ToolCalling,
                ExecutionCapability::ImageGeneration,
            ],
            supports_model_listing: true,
            is_local: false,
            sort_order: 10,
        },
        SnapshotProviderSpec {
            id: "qwen".to_owned(),
            display_name: "Alibaba Cloud Model Studio".to_owned(),
            chat_protocol: Some(ChatModelProtocol::OpenAiChat),
            media_protocol: Some(super::MediaDriver::DashScope),
            image_reference_protocol: None,
            default_base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1/".to_owned(),
            endpoint_presets: vec![ProviderEndpointPreset {
                id: "china".to_owned(),
                label: "China".to_owned(),
                base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1/".to_owned(),
            }],
            capabilities: vec![
                ExecutionCapability::TextGeneration,
                ExecutionCapability::ToolCalling,
                ExecutionCapability::ImageGeneration,
                ExecutionCapability::VideoGeneration,
            ],
            supports_model_listing: true,
            is_local: false,
            sort_order: 20,
        },
        // Invalid entry with forbidden embedding capability must be rejected fail-closed
        SnapshotProviderSpec {
            id: "bad-embed".to_owned(),
            display_name: "Bad".to_owned(),
            chat_protocol: Some(ChatModelProtocol::OpenAiChat),
            media_protocol: None,
            image_reference_protocol: None,
            default_base_url: "https://example.com/v1/".to_owned(),
            endpoint_presets: Vec::new(),
            capabilities: vec![ExecutionCapability::Embedding],
            supports_model_listing: false,
            is_local: false,
            sort_order: 30,
        },
    ]);

    assert_eq!(applied, 2);
    assert_eq!(descriptors().len(), 2);
    assert!(descriptor("bad-embed").is_none());
    assert!(genai_adapter("openai").is_some());
    assert!(resolve_provider("openai").as_image_generation().is_some());
    assert!(resolve_provider("qwen").as_video_generation().is_some());

    apply_snapshot_providers(Vec::new());
}
