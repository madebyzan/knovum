use super::{
    apply_snapshot_providers, descriptor, descriptors, supported_model_kinds, ImageProtocol,
    ProviderEndpointPreset, SnapshotProviderSpec, VideoProtocol,
};
use crate::{
    contracts::{ModelKind, TextModelProtocol},
    model_turn::genai_adapter,
    providers::{resolve_image_capability, resolve_video_capability},
};

#[test]
fn applies_verified_providers_and_enforces_cloud_declared_protocols_and_logos() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let applied = apply_snapshot_providers(vec![
        SnapshotProviderSpec {
            id: "openai".to_owned(),
            display_name: "OpenAI".to_owned(),
            logo_url: Some("https://knovum.app/images/providers/openai.svg".to_owned()),
            logo_monochrome: true,
            text_protocol: Some(TextModelProtocol::OpenAiResponses),
            image_protocol: Some(ImageProtocol::OpenAiImages),
            video_protocol: Some(VideoProtocol::OpenAiVideos),
            supported_model_kinds: vec![ModelKind::Text, ModelKind::Image, ModelKind::Video],
            default_base_url: "https://api.openai.com/v1/".to_owned(),
            endpoint_presets: Vec::new(),
            supports_model_listing: true,
            is_local: false,
            is_managed: false,
            sort_order: 10,
        },
        SnapshotProviderSpec {
            id: "gemini".to_owned(),
            display_name: "Google Gemini".to_owned(),
            logo_url: Some("https://knovum.app/images/providers/gemini.svg".to_owned()),
            logo_monochrome: false,
            text_protocol: Some(TextModelProtocol::Gemini),
            image_protocol: Some(ImageProtocol::GeminiImages),
            video_protocol: Some(VideoProtocol::GeminiInteractions),
            supported_model_kinds: vec![ModelKind::Text, ModelKind::Image, ModelKind::Video],
            default_base_url: "https://generativelanguage.googleapis.com/v1beta/".to_owned(),
            endpoint_presets: vec![ProviderEndpointPreset {
                id: "default".to_owned(),
                label: "Default".to_owned(),
                base_url: "https://generativelanguage.googleapis.com/v1beta/".to_owned(),
            }],
            supports_model_listing: true,
            is_local: false,
            is_managed: false,
            sort_order: 20,
        },
        // Non-HTTPS logo URL must be rejected fail-closed.
        SnapshotProviderSpec {
            id: "insecure-logo".to_owned(),
            display_name: "Insecure".to_owned(),
            logo_url: Some("http://example.com/logo.svg".to_owned()),
            logo_monochrome: false,
            text_protocol: Some(TextModelProtocol::OpenAiChat),
            image_protocol: None,
            video_protocol: None,
            supported_model_kinds: vec![ModelKind::Text],
            default_base_url: "https://example.com/v1/".to_owned(),
            endpoint_presets: Vec::new(),
            supports_model_listing: false,
            is_local: false,
            is_managed: false,
            sort_order: 30,
        },
        // Invalid entry declaring video without a video_protocol must be rejected fail-closed.
        SnapshotProviderSpec {
            id: "mismatched-kind".to_owned(),
            display_name: "Mismatched".to_owned(),
            logo_url: None,
            logo_monochrome: false,
            text_protocol: Some(TextModelProtocol::OpenAiChat),
            image_protocol: Some(ImageProtocol::OpenAiImages),
            video_protocol: None,
            supported_model_kinds: vec![ModelKind::Text, ModelKind::Video],
            default_base_url: "https://example.com/v1/".to_owned(),
            endpoint_presets: Vec::new(),
            supports_model_listing: false,
            is_local: false,
            is_managed: false,
            sort_order: 40,
        },
        // Contradictory managed + local entry must be rejected fail-closed.
        SnapshotProviderSpec {
            id: "managed-local".to_owned(),
            display_name: "Managed Local".to_owned(),
            logo_url: None,
            logo_monochrome: false,
            text_protocol: Some(TextModelProtocol::OpenAiChat),
            image_protocol: None,
            video_protocol: None,
            supported_model_kinds: vec![ModelKind::Text],
            default_base_url: "http://127.0.0.1:8787/v1/ai".to_owned(),
            endpoint_presets: Vec::new(),
            supports_model_listing: false,
            is_local: true,
            is_managed: true,
            sort_order: 50,
        },
        // Managed entry without a default_base_url must be rejected fail-closed.
        SnapshotProviderSpec {
            id: "managed-no-url".to_owned(),
            display_name: "Managed No URL".to_owned(),
            logo_url: None,
            logo_monochrome: false,
            text_protocol: Some(TextModelProtocol::OpenAiChat),
            image_protocol: None,
            video_protocol: None,
            supported_model_kinds: vec![ModelKind::Text],
            default_base_url: "   ".to_owned(),
            endpoint_presets: Vec::new(),
            supports_model_listing: false,
            is_local: false,
            is_managed: true,
            sort_order: 60,
        },
    ]);

    assert_eq!(applied, 2);
    assert_eq!(descriptors().len(), 2);
    assert!(descriptor("insecure-logo").is_none());
    assert!(descriptor("mismatched-kind").is_none());
    assert!(descriptor("managed-local").is_none());
    assert!(descriptor("managed-no-url").is_none());
    assert_eq!(
        descriptor("openai").and_then(|item| item.logo_url),
        Some("https://knovum.app/images/providers/openai.svg".to_owned())
    );
    assert_eq!(
        supported_model_kinds("openai"),
        vec![ModelKind::Text, ModelKind::Image, ModelKind::Video]
    );
    assert_eq!(
        supported_model_kinds("gemini"),
        vec![ModelKind::Text, ModelKind::Image, ModelKind::Video]
    );
    assert_eq!(
        genai_adapter("openai"),
        Some(genai::adapter::AdapterKind::OpenAIResp)
    );
    assert_eq!(
        genai_adapter("gemini"),
        Some(genai::adapter::AdapterKind::Gemini)
    );
    assert!(resolve_image_capability("openai").is_some());
    assert!(resolve_video_capability("openai").is_some());
    assert!(resolve_image_capability("gemini").is_some());
    assert!(resolve_video_capability("gemini").is_some());

    apply_snapshot_providers(vec![SnapshotProviderSpec {
        id: "openrouter".to_owned(),
        display_name: "OpenRouter".to_owned(),
        logo_url: None,
        logo_monochrome: false,
        text_protocol: Some(TextModelProtocol::OpenAiChat),
        image_protocol: Some(ImageProtocol::OpenAiChatImages),
        video_protocol: None,
        supported_model_kinds: vec![ModelKind::Text, ModelKind::Image],
        default_base_url: "https://openrouter.ai/api/v1/".to_owned(),
        endpoint_presets: Vec::new(),
        supports_model_listing: true,
        is_local: false,
        is_managed: false,
        sort_order: 30,
    }]);
    assert_eq!(
        genai_adapter("openrouter"),
        Some(genai::adapter::AdapterKind::OpenAI)
    );
    assert!(resolve_image_capability("openrouter").is_some());
    assert!(resolve_video_capability("openrouter").is_none());

    apply_snapshot_providers(Vec::new());
}
