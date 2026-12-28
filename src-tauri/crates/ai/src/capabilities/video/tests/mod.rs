use super::{model_spec, validate, VideoGenerationRequest};
use crate::contracts::ModelExecutionTarget;
use crate::contracts::{ImageReference, VideoAspectRatio, VideoInputMode, VideoTaskInput};
use crate::models::spec::{VideoDuration, VideoModelSpec};

#[test]
fn a_request_inside_the_models_spec_keeps_the_mode_it_asked_for() {
    let spec = every_mode_spec();
    for (task, mode) in [
        (VideoTaskInput::TextToVideo, VideoInputMode::TextToVideo),
        (
            VideoTaskInput::ImageToVideo {
                first_frame: frame(16),
            },
            VideoInputMode::ImageToVideo,
        ),
        (
            VideoTaskInput::FirstLastFrame {
                first_frame: frame(16),
                last_frame: frame(16),
            },
            VideoInputMode::FirstLastFrame,
        ),
        (
            VideoTaskInput::ReferenceImages { images: frames(4) },
            VideoInputMode::ReferenceImages,
        ),
    ] {
        let validated = validate(&request(10, task), &spec);
        assert!(
            validated.is_ok(),
            "{} is what the request asked for",
            mode.label()
        );
    }
}

#[test]
fn a_mode_the_model_does_not_publish_is_refused_before_anything_is_uploaded() {
    let spec = VideoModelSpec {
        input_modes: vec![VideoInputMode::TextToVideo, VideoInputMode::ImageToVideo],
        ..every_mode_spec()
    };
    let keyframed = VideoTaskInput::FirstLastFrame {
        first_frame: frame(16),
        last_frame: frame(16),
    };
    let error = validate(&request(10, keyframed), &spec).unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(
        error
            .message
            .contains("generating a video from a first and a last frame"),
        "{}",
        error.message
    );
}

#[test]
fn a_length_outside_what_the_model_publishes_is_refused() {
    let spanned = VideoModelSpec {
        durations_seconds: VideoDuration::span(2, 15).offered(),
        ..every_mode_spec()
    };
    let error = validate(&request(20, VideoTaskInput::TextToVideo), &spanned).unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation::app_error::AppErrorCode::InvalidRequest
    );
    assert!(
        error.message.contains("5 or 10 or 15 seconds, not 20"),
        "{}",
        error.message
    );

    let chosen = VideoModelSpec {
        durations_seconds: VideoDuration::choices([5, 10]).offered(),
        ..every_mode_spec()
    };
    assert!(validate(&request(15, VideoTaskInput::TextToVideo), &chosen).is_err());
    assert!(validate(&request(10, VideoTaskInput::TextToVideo), &chosen).is_ok());
}

#[test]
fn a_frame_the_model_does_not_honour_is_refused() {
    let spec = VideoModelSpec {
        aspect_ratios: vec![VideoAspectRatio::Widescreen, VideoAspectRatio::Vertical],
        ..every_mode_spec()
    };
    let mut request = request(10, VideoTaskInput::TextToVideo);
    request.aspect_ratio = VideoAspectRatio::Square;
    let error = validate(&request, &spec).unwrap_err();
    assert!(
        error.message.contains("does not generate 1:1 videos"),
        "{}",
        error.message
    );
}

#[test]
fn a_model_that_takes_its_frame_from_the_picture_honours_any_frame() {
    let spec = VideoModelSpec {
        aspect_ratios: Vec::new(),
        ..every_mode_spec()
    };
    for ratio in VideoAspectRatio::ALL {
        let mut request = request(10, VideoTaskInput::TextToVideo);
        request.aspect_ratio = ratio;
        assert!(validate(&request, &spec).is_ok(), "{ratio:?} is honoured");
    }
}

#[test]
fn a_frame_the_mode_does_not_carry_is_refused_rather_than_dropped() {
    let empty = VideoTaskInput::ReferenceImages { images: Vec::new() };
    let error = validate(&request(10, empty), &every_mode_spec()).unwrap_err();
    assert!(
        error
            .message
            .contains("takes 4 images; the request carries 0"),
        "{}",
        error.message
    );

    let oversized = VideoModelSpec {
        max_bytes_per_image: 32,
        ..every_mode_spec()
    };
    let heavy = VideoTaskInput::ImageToVideo {
        first_frame: frame(33),
    };
    let error = validate(&request(10, heavy), &oversized).unwrap_err();
    assert!(
        error.message.contains("exceeds the 32 byte limit"),
        "{}",
        error.message
    );
}

#[test]
fn a_request_without_words_is_refused() {
    let mut request = request(10, VideoTaskInput::TextToVideo);
    request.prompt = "   ".into();
    let error = validate(&request, &every_mode_spec()).unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation::app_error::AppErrorCode::InvalidRequest
    );
    assert_eq!(error.message, "Video prompt is required");
}

#[test]
fn the_catalog_is_the_spec_of_a_configured_model() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    crate::models::spec::catalog::apply_snapshot_models(vec![
        crate::models::spec::catalog::SnapshotModelSpec {
            id: "qwen/wan3.0-video".to_owned(),
            provider_id: "qwen".to_owned(),
            model_pattern: "wan3.0-video".to_owned(),
            kind: crate::contracts::ModelKind::Video,
            traits: Vec::new(),
            context_window_tokens: None,
            max_output_tokens: None,
            image_spec: None,
            video_spec: Some(VideoModelSpec {
                input_modes: vec![
                    VideoInputMode::TextToVideo,
                    VideoInputMode::ImageToVideo,
                    VideoInputMode::FirstLastFrame,
                    VideoInputMode::ReferenceImages,
                ],
                aspect_ratios: VideoAspectRatio::ALL.to_vec(),
                durations_seconds: vec![5, 10, 15],
                max_reference_images: 5,
                max_bytes_per_image: 20 * 1024 * 1024,
                resolutions: None,
                default_resolution: None,
                audio_mode: None,
                default_audio: None,
            }),
            credit_cost_input_per_1m: 0,
            credit_cost_output_per_1m: 0,
            credit_cost_per_request: 0,
            pricing_tiers: Vec::new(),
        },
    ]);
    let spec = model_spec(&target("wan3.0-video")).expect("the catalog publishes this model");
    assert!(spec.supports(VideoInputMode::FirstLastFrame));
    assert!(spec.supports(VideoInputMode::ReferenceImages));
    assert_eq!(spec.reference_budget(VideoInputMode::ImageToVideo), 1);
    assert_eq!(spec.reference_budget(VideoInputMode::FirstLastFrame), 2);
    assert_eq!(
        spec.reference_budget(VideoInputMode::ReferenceImages),
        usize::from(spec.max_reference_images)
    );
    assert!(spec.durations_seconds.contains(&5));
    assert!(spec.durations_seconds.contains(&15));
    assert!(!spec.durations_seconds.contains(&31));
    crate::models::spec::catalog::apply_snapshot_models(Vec::new());
}

#[test]
fn audio_and_resolution_rules_are_enforced_without_silent_coercion() {
    let silent_spec = VideoModelSpec {
        resolutions: Some(vec!["720p".into(), "1080p".into()]),
        default_resolution: Some("720p".into()),
        audio_mode: Some(crate::contracts::VideoAudioMode::None),
        ..every_mode_spec()
    };
    let mut req = request(10, VideoTaskInput::TextToVideo);
    let (res, audio) = validate(&req, &silent_spec).expect("defaults resolve");
    assert_eq!(res.as_deref(), Some("720p"));
    assert_eq!(audio, None, "silent-only models must not emit audio: false");

    req.audio = Some(true);
    assert!(validate(&req, &silent_spec).is_err());

    req.audio = None;
    req.resolution = Some("4K".into());
    assert!(validate(&req, &silent_spec).is_err());

    let always_audio_spec = VideoModelSpec {
        audio_mode: Some(crate::contracts::VideoAudioMode::Always),
        ..every_mode_spec()
    };
    let mut req_always = request(10, VideoTaskInput::TextToVideo);
    req_always.audio = Some(false);
    assert!(validate(&req_always, &always_audio_spec).is_err());
    req_always.audio = None;
    assert_eq!(
        validate(&req_always, &always_audio_spec).unwrap().1,
        Some(true)
    );
}

#[test]
fn a_model_that_generates_no_video_has_no_video_spec() {
    let error = model_spec(&target("qwen-image-3.0")).unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation::app_error::AppErrorCode::CapabilityNotSupported
    );
}

/// A model that publishes every mode, a wide span of lengths and a small frame
/// budget, so a test can move one bound at a time.
fn every_mode_spec() -> VideoModelSpec {
    VideoModelSpec {
        input_modes: vec![
            VideoInputMode::TextToVideo,
            VideoInputMode::ImageToVideo,
            VideoInputMode::FirstLastFrame,
            VideoInputMode::ReferenceImages,
        ],
        aspect_ratios: VideoAspectRatio::ALL.to_vec(),
        durations_seconds: VideoDuration::span(2, 30).offered(),
        max_reference_images: 4,
        max_bytes_per_image: 1024,
        resolutions: None,
        default_resolution: None,
        audio_mode: None,
        default_audio: None,
    }
}

fn target(model: &str) -> ModelExecutionTarget {
    ModelExecutionTarget {
        kind: crate::contracts::ModelKind::Video,
        traits: Vec::new(),
        provider: "qwen".into(),
        model: model.into(),
        base_url: String::new(),
        temperature: 0.0,
        secret_key: String::new(),
        privacy_tier: crate::contracts::PrivacyTier::Standard,
    }
}

fn request(duration_seconds: u16, task: VideoTaskInput<ImageReference>) -> VideoGenerationRequest {
    VideoGenerationRequest {
        target: target("wan3.0-video"),
        prompt: "Slow dolly over a harbour".into(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds,
        resolution: None,
        audio: None,
        task,
    }
}

fn frames(count: usize) -> Vec<ImageReference> {
    (0..count).map(|_| frame(16)).collect()
}

fn frame(bytes: usize) -> ImageReference {
    ImageReference {
        png: vec![0u8; bytes],
    }
}
