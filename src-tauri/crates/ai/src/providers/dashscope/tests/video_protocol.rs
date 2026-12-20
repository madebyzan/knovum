//! Which protocol an identifier selects, what it refuses, and the literal sizes
//! each generation publishes.

use super::{
    one_frame, refused, request, submitted, two_frames, two_references, PROMPT, VIDEO_SYNTHESIS,
};
use crate::contracts::{VideoAspectRatio, VideoGenerationInput, VideoTaskInput};
use crate::providers::dashscope::protocol::{create_wan_request, PixelTier, VideoProtocol};

#[test]
fn every_model_family_selects_its_documented_protocol() {
    assert_eq!(
        VideoProtocol::of("wan3.0-video-prime"),
        VideoProtocol::Unified {
            ratio: true,
            last_frame: true
        }
    );
    assert_eq!(
        VideoProtocol::of("wan2.7-i2v-2026-04-25"),
        VideoProtocol::Unified {
            ratio: false,
            last_frame: true
        }
    );
    assert_eq!(
        VideoProtocol::of("wan2.7-r2v-2026-06-12"),
        VideoProtocol::Unified {
            ratio: true,
            last_frame: false
        }
    );
    assert_eq!(
        VideoProtocol::of("wan2.6-i2v-flash"),
        VideoProtocol::LegacyFirstFrame {
            tier: PixelTier::Pixels720
        }
    );
    assert_eq!(
        VideoProtocol::of("wan2.2-i2v-plus"),
        VideoProtocol::LegacyFirstFrame {
            tier: PixelTier::Pixels1080
        }
    );
    assert_eq!(
        VideoProtocol::of("wan2.5-t2v-preview"),
        VideoProtocol::LegacyTextToVideo {
            tier: PixelTier::Pixels720
        }
    );
    assert_eq!(
        VideoProtocol::of("wan2.2-t2v-plus"),
        VideoProtocol::LegacyTextToVideo {
            tier: PixelTier::Pixels1080
        }
    );
    assert_eq!(
        VideoProtocol::of("wan2.6-r2v"),
        VideoProtocol::LegacyReferences
    );
    assert_eq!(
        VideoProtocol::of("wanx2.1-vace-plus"),
        VideoProtocol::LegacyVace
    );
    assert_eq!(
        VideoProtocol::of("wanx2.1-kf2v-plus"),
        VideoProtocol::LegacyKeyframes
    );
}

#[test]
fn a_model_that_documents_no_last_frame_refuses_one() {
    let error = refused("wan2.7-r2v", two_frames());
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(error.message.contains("a first and a last frame"));
}

#[test]
fn a_legacy_first_frame_model_refuses_a_reference_list() {
    let error = refused("wan2.6-i2v", two_references());
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(error.message.contains("reference images"));
}

#[test]
fn a_legacy_prompt_only_model_refuses_a_frame() {
    let error = refused("wan2.6-t2v", one_frame());
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(error.message.contains("a first frame"));
}

#[test]
fn a_keyframe_model_refuses_a_reference_list() {
    let error = refused("wan2.2-kf2v-flash", two_references());
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(error.message.contains("reference images"));
}

#[test]
fn the_legacy_size_literals_follow_the_tier_the_model_publishes() {
    let size = |model: &str, ratio: VideoAspectRatio| {
        let input = VideoGenerationInput {
            aspect_ratio: ratio,
            ..request(VideoTaskInput::TextToVideo)
        };
        let submission = create_wan_request(model, &input).expect("a documented request");
        let body = serde_json::to_value(&submission.request).expect("request serializes");
        body["parameters"]["size"].as_str().map(str::to_owned)
    };
    assert_eq!(
        size("wan2.6-t2v", VideoAspectRatio::Vertical).as_deref(),
        Some("720*1280")
    );
    assert_eq!(
        size("wan2.6-r2v", VideoAspectRatio::Square).as_deref(),
        Some("960*960")
    );
    // wan2.2-t2v-plus publishes 480P and 1080P only, so not the 720P literals.
    assert_eq!(
        size("wan2.2-t2v-plus", VideoAspectRatio::Square).as_deref(),
        Some("1440*1440")
    );
}

#[test]
fn a_thirty_second_clip_keeps_a_length_a_single_byte_could_not_hold() {
    let input = VideoGenerationInput {
        duration_seconds: 30,
        ..request(VideoTaskInput::TextToVideo)
    };
    let submission = create_wan_request("wan3.0-video", &input).expect("a documented request");
    let body = serde_json::to_value(&submission.request).expect("request serializes");
    assert_eq!(body["parameters"]["duration"], 30);
    assert_eq!(body["parameters"]["resolution"], "720P");
}

#[test]
fn a_reference_model_still_takes_a_prompt_alone() {
    let (path, body) = submitted("wan2.6-r2v", VideoTaskInput::TextToVideo);
    assert_eq!(path, VIDEO_SYNTHESIS);
    // wan2.6-r2v documents zero references as valid, so the field is omitted
    // rather than the mode being refused.
    assert!(body["input"].get("reference_urls").is_none());
    assert_eq!(body["input"]["prompt"], PROMPT);
    assert_eq!(body["parameters"]["size"], "1280*720");
}

#[test]
fn vace_refuses_a_prompt_it_has_no_picture_to_work_on() {
    let error = refused("wanx2.1-vace-plus", VideoTaskInput::TextToVideo);
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(error.message.contains("from a prompt"));
}
