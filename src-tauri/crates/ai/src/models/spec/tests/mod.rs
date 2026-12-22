use crate::contracts::{
    ChatModelProtocol, ExecutionCapability, ImageAspectRatio, ImageInputMode, PrivacyTier,
    VideoAspectRatio, VideoInputMode,
};
use crate::models::spec::{
    catalog::{self, SnapshotModelSpec},
    ImageModelSpec, ModelSpecProvenance, VideoDuration, VideoModelSpec,
};
use crate::registry::{self, SnapshotProviderSpec};

fn install_sample_catalog() {
    registry::apply_snapshot_providers(vec![
        SnapshotProviderSpec {
            id: "gemini".to_owned(),
            display_name: "Google Gemini".to_owned(),
            chat_protocol: Some(ChatModelProtocol::Gemini),
            media_protocol: Some(registry::MediaDriver::Gemini),
            image_reference_protocol: None,
            default_base_url: "https://generativelanguage.googleapis.com/v1beta/".to_owned(),
            endpoint_presets: Vec::new(),
            capabilities: vec![
                ExecutionCapability::TextGeneration,
                ExecutionCapability::ToolCalling,
                ExecutionCapability::VisionUnderstanding,
                ExecutionCapability::ImageGeneration,
                ExecutionCapability::VideoGeneration,
            ],
            supports_model_listing: true,
            is_local: false,
            sort_order: 10,
        },
        SnapshotProviderSpec {
            id: "anthropic".to_owned(),
            display_name: "Anthropic".to_owned(),
            chat_protocol: Some(ChatModelProtocol::Anthropic),
            media_protocol: None,
            image_reference_protocol: None,
            default_base_url: "https://api.anthropic.com/".to_owned(),
            endpoint_presets: Vec::new(),
            capabilities: vec![
                ExecutionCapability::TextGeneration,
                ExecutionCapability::ToolCalling,
                ExecutionCapability::VisionUnderstanding,
            ],
            supports_model_listing: true,
            is_local: false,
            sort_order: 20,
        },
    ]);
    catalog::apply_snapshot_models(vec![
        SnapshotModelSpec {
            provider_id: "gemini".to_owned(),
            model_pattern: "gemini-2.5-flash-image".to_owned(),
            capabilities: vec![ExecutionCapability::ImageGeneration],
            context_window: None,
            max_output_tokens: None,
            image_spec: Some(ImageModelSpec::with_references(
                3,
                7 * 1024 * 1024,
                ImageAspectRatio::ALL.to_vec(),
            )),
            video_spec: None,
        },
        SnapshotModelSpec {
            provider_id: "gemini".to_owned(),
            model_pattern: "veo-3.0".to_owned(),
            capabilities: vec![ExecutionCapability::VideoGeneration],
            context_window: None,
            max_output_tokens: None,
            image_spec: None,
            video_spec: Some(VideoModelSpec {
                input_modes: vec![
                    VideoInputMode::TextToVideo,
                    VideoInputMode::ImageToVideo,
                    VideoInputMode::FirstLastFrame,
                    VideoInputMode::ReferenceImages,
                ],
                aspect_ratios: vec![VideoAspectRatio::Widescreen, VideoAspectRatio::Vertical],
                durations_seconds: vec![5, 8],
                max_reference_images: 3,
                max_bytes_per_image: 20 * 1024 * 1024,
            }),
        },
    ]);
}

fn clear_sample_catalog() {
    registry::apply_snapshot_providers(Vec::new());
    catalog::apply_snapshot_models(Vec::new());
}

#[test]
fn snapshot_catalog_matches_dated_variants_and_falls_back_to_provider_protocol() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    install_sample_catalog();

    let dated = catalog::spec("gemini", "gemini-2.5-flash-image-2026-06-22");
    let family = catalog::spec("gemini", "gemini-2.5-flash-image");
    assert_eq!(dated, family);
    assert_eq!(dated.provenance, ModelSpecProvenance::Catalog);
    assert_eq!(dated.image.map(|image| image.max_reference_images), Some(3));

    let unlisted_media = catalog::spec("gemini", "unlisted-model");
    assert_eq!(unlisted_media.provenance, ModelSpecProvenance::Protocol);
    assert!(unlisted_media.image.is_some());
    assert!(unlisted_media.video.is_some());

    let text_only = catalog::spec("anthropic", "unlisted-claude");
    assert_eq!(text_only.provenance, ModelSpecProvenance::Protocol);
    assert!(text_only.image.is_none());
    assert!(text_only.video.is_none());

    let target = crate::contracts::ModelExecutionTarget {
        provider: "gemini".into(),
        model: "veo-3.0-preview".into(),
        base_url: "https://generativelanguage.googleapis.com/v1beta/".into(),
        temperature: 0.2,
        secret_key: "integrations.ai.connections.test.api-key".into(),
        capabilities: vec![ExecutionCapability::VideoGeneration],
        privacy_tier: PrivacyTier::Standard,
    };
    let resolved = crate::models::spec::of_target(&target).expect("known target resolves");
    assert!(resolved
        .video
        .expect("veo video spec")
        .supports(VideoInputMode::FirstLastFrame));

    clear_sample_catalog();
}

#[test]
fn video_durations_and_reference_budgets_are_enforced() {
    assert!(VideoDuration::fixed(5).offered().contains(&5));
    assert!(!VideoDuration::fixed(5).offered().contains(&10));
    assert_eq!(VideoDuration::span(2, 30).offered(), vec![5, 10, 15]);
    assert_eq!(VideoDuration::choices([4, 6, 8]).offered(), vec![4, 6, 8]);

    let spec = VideoModelSpec {
        input_modes: vec![
            VideoInputMode::TextToVideo,
            VideoInputMode::ImageToVideo,
            VideoInputMode::FirstLastFrame,
            VideoInputMode::ReferenceImages,
        ],
        aspect_ratios: VideoAspectRatio::ALL.to_vec(),
        durations_seconds: VideoDuration::span(2, 15).offered(),
        max_reference_images: 5,
        max_bytes_per_image: 20 * 1024 * 1024,
    };
    assert_eq!(spec.reference_budget(VideoInputMode::TextToVideo), 0);
    assert_eq!(spec.reference_budget(VideoInputMode::ImageToVideo), 1);
    assert_eq!(spec.reference_budget(VideoInputMode::FirstLastFrame), 2);
    assert_eq!(spec.reference_budget(VideoInputMode::ReferenceImages), 5);
}

#[test]
fn image_modes_follow_the_reference_budget() {
    let prompt_only = ImageModelSpec::prompt_only(ImageAspectRatio::ALL.to_vec());
    assert_eq!(prompt_only.input_modes, vec![ImageInputMode::TextToImage]);

    let one = ImageModelSpec::with_references(1, 1024, ImageAspectRatio::ALL.to_vec());
    assert!(one.supports(ImageInputMode::ImageToImage));
    assert!(!one.supports(ImageInputMode::MultiReference));

    let many = ImageModelSpec::with_references(3, 1024, ImageAspectRatio::ALL.to_vec());
    assert!(many.supports(ImageInputMode::MultiReference));
}
