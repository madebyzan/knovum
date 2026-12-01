use crate::ai::contracts::{
    ExecutionCapability, ImageAspectRatio, ImageInputMode, ProviderKind, VideoAspectRatio,
    VideoInputMode,
};
use crate::ai::models::spec::{
    catalog, ImageModelSpec, ModelSpecProvenance, VideoDuration, VideoModelSpec,
};
use crate::ai::providers::{self, image_references::ReferenceApi};

/// A dated snapshot is answered by the entry that names its family, and the
/// most specific entry wins - a shorter prefix must not give different limits.
#[test]
fn the_most_specific_entry_answers() {
    let snapshot = catalog::spec(ProviderKind::DashScope, "qwen-image-2.0-pro-2026-06-22");
    let family = catalog::spec(ProviderKind::DashScope, "qwen-image-2.0");
    assert_eq!(snapshot, family);
    assert_eq!(snapshot.provenance, ModelSpecProvenance::Catalog);

    let pro = catalog::spec(ProviderKind::DashScope, "wan2.7-image-pro");
    assert_eq!(
        pro.image.map(|image| image.max_reference_images),
        Some(9),
        "wan2.7-image reads nine references per the Model Studio API reference"
    );
}

/// A model nobody verified is still served, by the shape its provider's API
/// has, and says so wherever the spec is shown.
#[test]
fn an_unlisted_model_falls_back_to_its_provider_protocol() {
    let unknown = catalog::spec(ProviderKind::DashScope, "a-model-nobody-published");
    assert_eq!(unknown.provenance, ModelSpecProvenance::Protocol);
    assert!(unknown.image.is_some());
}

/// A provider whose API publishes no generation has no media spec to give, for
/// any identifier at all.
#[test]
fn a_provider_without_a_generation_api_has_no_media_spec() {
    for provider in [
        ProviderKind::Anthropic,
        ProviderKind::DeepSeek,
        ProviderKind::Ollama,
        ProviderKind::Cohere,
    ] {
        let spec = catalog::spec(provider, "anything-at-all");
        assert!(spec.image.is_none(), "{provider} claims image generation");
        assert!(spec.video.is_none(), "{provider} claims video generation");
    }
}

/// A spec that promises a mode has to be able to carry it: reference modes need
/// a reference budget, a frame mode needs a frame, and every frame it honours is
/// one the product actually offers.
#[test]
fn every_catalogued_spec_can_carry_what_it_promises() {
    for (provider, pattern, spec) in catalog::catalogued() {
        let subject = format!("{provider}:{pattern}");
        if let Some(image) = &spec.image {
            assert!(
                !image.aspect_ratios.is_empty(),
                "{subject} generates images but honours no frame"
            );
            assert!(
                !image.input_modes.is_empty(),
                "{subject} generates images in no way at all"
            );
            if image.supports(ImageInputMode::ImageToImage) {
                assert!(
                    image.max_reference_images >= 1,
                    "{subject} reads no reference"
                );
                assert!(image.max_bytes_per_image > 0, "{subject} allows no bytes");
            }
            if image.supports(ImageInputMode::MultiReference) {
                assert!(
                    image.max_reference_images >= 2,
                    "{subject} reads several references but budgets one"
                );
            }
            for ratio in &image.aspect_ratios {
                assert!(
                    ImageAspectRatio::ALL.contains(ratio),
                    "{subject} offers a frame the product does not"
                );
            }
        }
        if let Some(video) = &spec.video {
            assert!(
                !video.input_modes.is_empty(),
                "{subject} generates video in no way at all"
            );
            // A reference-only model is a real vendor shape (Together's
            // wan2.7-r2v rejects a frame outright), so text-to-video is not
            // universal; what is universal is that a mode exists.
            if video.supports(VideoInputMode::FirstLastFrame) {
                assert!(
                    video.supports(VideoInputMode::ImageToVideo),
                    "{subject} pins both ends but cannot pin one"
                );
            }
            if video.supports(VideoInputMode::ReferenceImages) {
                assert!(
                    video.max_reference_images >= 1,
                    "{subject} takes a reference set of nothing"
                );
            }
            assert!(
                !video.durations_seconds.is_empty(),
                "{subject} runs for no length at all"
            );
            for ratio in &video.aspect_ratios {
                assert!(
                    VideoAspectRatio::ALL.contains(ratio),
                    "{subject} offers a frame the product does not"
                );
            }
        }
        assert!(
            !spec.capabilities.is_empty(),
            "{subject} publishes no capability at all"
        );
        if spec.image.is_none() {
            assert!(
                !spec
                    .capabilities
                    .contains(&ExecutionCapability::ImageGeneration),
                "{subject} claims image generation without an image spec"
            );
        }
        if spec.video.is_none() {
            assert!(
                !spec
                    .capabilities
                    .contains(&ExecutionCapability::VideoGeneration),
                "{subject} claims video generation without a video spec"
            );
        }
    }
}

/// A provider descriptor that advertises a capability has to have an adapter
/// that executes it, and one that has an adapter has to advertise it. Neither
/// side may drift, or a routing choice is a promise nobody keeps.
#[test]
fn declared_capabilities_have_an_executor() {
    for descriptor in providers::registry::descriptors() {
        let provider = providers::resolve_provider(descriptor.id);
        for (capability, implemented) in [
            (
                ExecutionCapability::ImageGeneration,
                provider.as_image_generation().is_some(),
            ),
            (
                ExecutionCapability::VideoGeneration,
                provider.as_video_generation().is_some(),
            ),
        ] {
            assert_eq!(
                descriptor.capabilities.contains(&capability),
                implemented,
                "{} and its adapter disagree about {:?}",
                descriptor.id,
                capability
            );
        }
    }
}

/// Reference shapes are chosen by provider, so every provider whose catalog
/// gives an image model references must have a shape that can send one.
#[test]
fn catalogued_reference_models_reach_a_reference_shape() {
    for (provider, pattern, spec) in catalog::catalogued() {
        let Some(image) = &spec.image else { continue };
        if !image.supports(ImageInputMode::ImageToImage) {
            continue;
        }
        let served_by_openai_family = matches!(
            provider,
            ProviderKind::Grok
                | ProviderKind::Doubao
                | ProviderKind::OpenRouter
                | ProviderKind::SiliconFlow
                | ProviderKind::OpenAi
                | ProviderKind::OpenAiCompatible
                | ProviderKind::Groq
                | ProviderKind::Mistral
                | ProviderKind::StepFun
                | ProviderKind::Baidu
                | ProviderKind::SenseNova
                | ProviderKind::Zhipu
                | ProviderKind::Together
        );
        assert!(
            !served_by_openai_family || ReferenceApi::for_provider(provider).is_some(),
            "{provider}:{pattern} reads a reference image but no adapter can send one"
        );
    }
}

/// A request is admitted exactly when its length is one the model publishes.
#[test]
fn a_duration_admits_exactly_what_it_publishes() {
    assert!(VideoDuration::fixed(5).offered().contains(&5));
    assert!(!VideoDuration::fixed(5).offered().contains(&10));
    assert!(VideoDuration::span(2, 15).offered().contains(&10));
    assert!(VideoDuration::choices([4, 6, 8]).offered().contains(&6));
    assert!(!VideoDuration::choices([4, 6, 8]).offered().contains(&5));
    assert_eq!(VideoDuration::span(2, 30).offered(), vec![5, 10, 15]);
    assert_eq!(VideoDuration::choices([4, 6, 8]).offered(), vec![4, 6, 8]);
    assert_eq!(VideoDuration::fixed(6).offered(), vec![6]);
}

/// The reference budget is per mode, which is what keeps a last frame from
/// travelling as an unlabelled extra picture.
#[test]
fn a_reference_budget_follows_the_mode() {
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

/// Image modes follow from the reference budget, so a spec can never promise a
/// mode its own limits refuse.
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

/// The spec travels with the resolved target, so a Run replays against the same
/// model facts it was admitted with.
#[test]
fn a_target_resolves_to_its_own_spec() {
    let target = crate::ai::contracts::ModelExecutionTarget {
        provider: "qwen".into(),
        model: "wan2.7-i2v".into(),
        base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1/".into(),
        temperature: 0.2,
        secret_key: "integrations.ai.connections.test.api-key".into(),
        capabilities: vec![ExecutionCapability::VideoGeneration],
    };
    let spec = crate::ai::models::spec::of_target(&target).expect("a known provider resolves");
    let video = spec.video.expect("wan2.7-i2v generates video");
    assert!(video.supports(VideoInputMode::FirstLastFrame));
    assert!(
        video.aspect_ratios.is_empty(),
        "wan2.7-i2v takes the frame from the picture, not from a ratio"
    );

    let unknown_provider = crate::ai::contracts::ModelExecutionTarget {
        provider: "not-a-provider".into(),
        ..target
    };
    assert!(crate::ai::models::spec::of_target(&unknown_provider).is_err());
}

#[test]
fn minimax_i2v_requires_a_first_frame() {
    let spec = catalog::spec(ProviderKind::MiniMax, "I2V-01");
    let video = spec.video.expect("I2V-01 generates video");
    assert!(video.supports(VideoInputMode::ImageToVideo));
    assert!(!video.supports(VideoInputMode::TextToVideo));
}

#[test]
fn unlisted_models_inherit_their_provider_descriptor_capabilities() {
    for descriptor in providers::registry::descriptors() {
        let spec = catalog::spec(descriptor.id, "unlisted-model-identifier");
        assert_eq!(spec.provenance, ModelSpecProvenance::Protocol);
        assert_eq!(
            spec.capabilities.as_slice(),
            descriptor.capabilities,
            "{} protocol capabilities drifted from ProviderDescriptor",
            descriptor.id
        );
    }
}
