use super::{
    apply_snapshot_providers, descriptor, descriptors, supported_model_kinds,
    ProviderEndpointPreset, SnapshotProviderSpec,
};
use crate::{
    contracts::{ChatModelProtocol, ModelKind},
    model_turn::genai_adapter,
    providers::resolve_provider,
};

#[test]
fn applies_verified_providers_and_enforces_cloud_declared_supported_kinds() {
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
            supported_model_kinds: vec![ModelKind::Chat, ModelKind::Image],
            default_base_url: "https://api.openai.com/v1/".to_owned(),
            endpoint_presets: Vec::new(),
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
            supported_model_kinds: vec![ModelKind::Chat, ModelKind::Image, ModelKind::Video],
            default_base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1/".to_owned(),
            endpoint_presets: vec![ProviderEndpointPreset {
                id: "china".to_owned(),
                label: "China".to_owned(),
                base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1/".to_owned(),
            }],
            supports_model_listing: true,
            is_local: false,
            sort_order: 20,
        },
        // Invalid entry with neither chat nor media protocol must be rejected fail-closed.
        SnapshotProviderSpec {
            id: "no-protocol".to_owned(),
            display_name: "Broken".to_owned(),
            chat_protocol: None,
            media_protocol: None,
            image_reference_protocol: None,
            supported_model_kinds: vec![ModelKind::Chat],
            default_base_url: "https://example.com/v1/".to_owned(),
            endpoint_presets: Vec::new(),
            supports_model_listing: false,
            is_local: false,
            sort_order: 30,
        },
        // Invalid entry declaring video without a media protocol must be rejected fail-closed.
        SnapshotProviderSpec {
            id: "mismatched-kind".to_owned(),
            display_name: "Mismatched".to_owned(),
            chat_protocol: Some(ChatModelProtocol::OpenAiChat),
            media_protocol: None,
            image_reference_protocol: None,
            supported_model_kinds: vec![ModelKind::Chat, ModelKind::Video],
            default_base_url: "https://example.com/v1/".to_owned(),
            endpoint_presets: Vec::new(),
            supports_model_listing: false,
            is_local: false,
            sort_order: 40,
        },
    ]);

    assert_eq!(applied, 2);
    assert_eq!(descriptors().len(), 2);
    assert!(descriptor("no-protocol").is_none());
    assert!(descriptor("mismatched-kind").is_none());
    assert_eq!(
        supported_model_kinds("openai"),
        vec![ModelKind::Chat, ModelKind::Image]
    );
    assert_eq!(
        supported_model_kinds("qwen"),
        vec![ModelKind::Chat, ModelKind::Image, ModelKind::Video]
    );
    assert!(genai_adapter("openai").is_some());
    assert!(resolve_provider("openai").as_image_generation().is_some());
    assert!(resolve_provider("qwen").as_video_generation().is_some());

    apply_snapshot_providers(Vec::new());
}
