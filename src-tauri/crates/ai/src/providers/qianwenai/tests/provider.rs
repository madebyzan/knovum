use super::api_root;
use crate::{contracts::ProviderId, providers::resolve_provider};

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
fn qianwenai_media_adapters_are_registered() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    crate::registry::apply_snapshot_providers(vec![crate::registry::SnapshotProviderSpec {
        id: "qianwenai".to_owned(),
        display_name: "Qianwen AI".to_owned(),
        chat_protocol: Some(crate::contracts::ChatModelProtocol::OpenAiChat),
        media_protocol: Some(crate::registry::MediaDriver::QianwenAi),
        image_reference_protocol: None,
        default_base_url: "https://maas.qianwenaiapi.com/compatible-mode/v1/".to_owned(),
        endpoint_presets: Vec::new(),
        capabilities: vec![
            crate::contracts::ExecutionCapability::TextGeneration,
            crate::contracts::ExecutionCapability::ToolCalling,
            crate::contracts::ExecutionCapability::ImageGeneration,
            crate::contracts::ExecutionCapability::VideoGeneration,
        ],
        supports_model_listing: true,
        is_local: false,
        sort_order: 10,
    }]);
    assert_eq!(
        ProviderId::parse("qianwenai").expect("valid id").as_str(),
        "qianwenai"
    );
    let provider = resolve_provider("qianwenai");
    assert!(provider.as_image_generation().is_some());
    assert!(provider.as_video_generation().is_some());
    crate::registry::apply_snapshot_providers(Vec::new());
}
