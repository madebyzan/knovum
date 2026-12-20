//! Which image path every model family posts to, whether that path is a task,
//! and the field each of them carries its pictures in.

use super::{
    image, image_refused, published, two_pictures, IMAGE_GENERATION, IMAGE_TO_IMAGE_SYNTHESIS,
    INLINE_FRAME, MULTIMODAL_GENERATION, PROMPT, PUBLIC_FRAME, TEXT_TO_IMAGE_SYNTHESIS,
};
use crate::contracts::ImageAspectRatio;
use crate::providers::dashscope::image::protocol::ImageProtocol;

const FRAME: Option<ImageAspectRatio> = Some(ImageAspectRatio::Square);

/// A prompt, and where every family sends one.
#[test]
fn a_prompt_routes_every_image_family_to_its_documented_path() {
    // One row per documented family: where a request of that mode posts, and
    // whether that path needs the asynchronous header.
    let families: [(&str, bool, &[&str]); 8] = [
        (
            MULTIMODAL_GENERATION,
            false,
            &["qwen-image-3.0-pro", "qwen-image-2.1-pro"],
        ),
        (
            MULTIMODAL_GENERATION,
            false,
            &["qwen-image-2.0-pro-2026-06-22", "z-image-turbo"],
        ),
        (
            MULTIMODAL_GENERATION,
            false,
            &["wan2.7-image-pro", "wan2.6-image"],
        ),
        (MULTIMODAL_GENERATION, false, &["wan2.6-t2i", "wan-image-x"]),
        (
            TEXT_TO_IMAGE_SYNTHESIS,
            true,
            &["wan2.5-t2i-preview", "wan2.2-t2i-flash"],
        ),
        (
            TEXT_TO_IMAGE_SYNTHESIS,
            true,
            &["wan2.2-t2i-plus", "wan2.1-t2i-turbo"],
        ),
        (
            TEXT_TO_IMAGE_SYNTHESIS,
            true,
            &["wanx2.1-t2i-plus", "wanx2.1-t2i-turbo"],
        ),
        (
            TEXT_TO_IMAGE_SYNTHESIS,
            true,
            &["wanx2.0-t2i-turbo", "wan2.0-t2i-legacy"],
        ),
    ];
    for (path, async_header, models) in families {
        for model in models {
            let submission = image(model, FRAME, Vec::new());
            assert_eq!(submission.path, path, "{model} posts a prompt elsewhere");
            assert_eq!(
                submission.async_header, async_header,
                "{model} sends the wrong header"
            );
        }
    }
}

/// An edit, and where every family sends one.
#[test]
fn an_edit_routes_every_image_family_to_its_documented_path() {
    let families: [(&str, bool, &[&str]); 3] = [
        (
            IMAGE_GENERATION,
            true,
            &["qwen-image-3.0", "wan2.7-image", "wan2.6-image"],
        ),
        (
            MULTIMODAL_GENERATION,
            false,
            &["qwen-image-2.1-turbo", "qwen-image-2.0", "wan-image-x"],
        ),
        (
            IMAGE_TO_IMAGE_SYNTHESIS,
            true,
            &["wan2.5-i2i-preview", "wan2.5-i2i-preview-2026-05-07"],
        ),
    ];
    for (path, async_header, models) in families {
        for model in models {
            let submission = image(model, FRAME, two_pictures());
            assert_eq!(submission.path, path, "{model} posts an edit elsewhere");
            assert_eq!(
                submission.async_header, async_header,
                "{model} sends the wrong header"
            );
        }
    }
}

#[test]
fn an_edit_carries_every_reference_before_the_prompt() {
    let submission = image("qwen-image-3.0-pro", FRAME, two_pictures());
    assert_eq!(submission.body["model"], "qwen-image-3.0-pro");
    let content = &submission.body["input"]["messages"][0]["content"];
    assert_eq!(content[0]["image"], PUBLIC_FRAME);
    assert_eq!(content[1]["image"], INLINE_FRAME);
    assert_eq!(content[2]["text"], PROMPT);
    assert_eq!(submission.body["parameters"]["n"], 1);
    // An edit keeps the frame of the picture it is given, so none is asked for.
    assert!(submission.body["parameters"].get("size").is_none());
}

#[test]
fn the_legacy_editors_carry_their_pictures_in_their_own_fields() {
    let fusion = image("wan2.5-i2i-preview", FRAME, two_pictures());
    assert_eq!(fusion.body["input"]["prompt"], PROMPT);
    assert_eq!(fusion.body["input"]["images"][0], PUBLIC_FRAME);
    assert_eq!(fusion.body["input"]["images"][1], INLINE_FRAME);

    // wanx2.1-imageedit edits the one picture it is given, and no mask.
    let base = image("wanx2.1-imageedit", FRAME, vec![published(PUBLIC_FRAME)]);
    assert_eq!(base.path, IMAGE_TO_IMAGE_SYNTHESIS);
    assert!(base.async_header);
    assert_eq!(base.body["input"]["base_image_url"], PUBLIC_FRAME);
    assert_eq!(base.body["input"]["function"], "description_edit");
    assert_eq!(base.body["input"]["prompt"], PROMPT);
    assert!(base.body["input"].get("mask_image_url").is_none());
    // The editor publishes no size and no prompt expansion of its own.
    assert!(base.body["parameters"].get("size").is_none());
    assert!(base.body["parameters"].get("prompt_extend").is_none());
}

#[test]
fn a_legacy_prompt_travels_flat_and_a_multimodal_one_as_a_message() {
    let legacy = image(
        "wan2.5-t2i-preview",
        Some(ImageAspectRatio::Widescreen),
        Vec::new(),
    );
    assert_eq!(legacy.body["input"]["prompt"], PROMPT);
    assert!(legacy.body["input"].get("messages").is_none());
    assert_eq!(legacy.body["parameters"]["size"], "1440*810");

    let multimodal = image(
        "qwen-image-2.0-pro",
        Some(ImageAspectRatio::Portrait),
        Vec::new(),
    );
    assert_eq!(
        multimodal.body["input"]["messages"][0]["content"][0]["text"],
        PROMPT
    );
    assert_eq!(multimodal.body["parameters"]["size"], "1024*1536");
}

#[test]
fn a_prompt_only_model_refuses_a_picture_its_protocol_has_no_field_for() {
    let error = image_refused("wan2.2-t2i-plus", FRAME, vec![published(PUBLIC_FRAME)]);
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(error.message.contains("one reference image"));
}

#[test]
fn a_legacy_editor_refuses_a_prompt_and_a_second_picture() {
    let prompt_only = image_refused("wan2.5-i2i-preview", FRAME, Vec::new());
    assert_eq!(
        prompt_only.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(prompt_only.message.contains("from a prompt"));

    let crowded = image_refused("wanx2.1-imageedit", FRAME, two_pictures());
    assert_eq!(
        crowded.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(crowded.message.contains("several reference images"));
}

#[test]
fn a_prompt_carries_a_frame_or_is_refused_before_the_request_is_built() {
    let frameless = image_refused("wan2.5-t2i-preview", None, Vec::new());
    assert_eq!(
        frameless.code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidRequest
    );
    let _ = frameless.message;

    let framed = image("wan2.5-t2i-preview", FRAME, Vec::new());
    assert_eq!(framed.body["parameters"]["watermark"], false);
}

#[test]
fn an_unlisted_identifier_falls_back_to_the_synchronous_read() {
    assert_eq!(
        ImageProtocol::of("wan3.1-image"),
        ImageProtocol::Messages {
            asynchronous: false,
        }
    );
    assert_eq!(
        ImageProtocol::of("wan2.6-image"),
        ImageProtocol::Messages { asynchronous: true }
    );
    assert_eq!(
        ImageProtocol::of("wanx2.0-t2i-turbo"),
        ImageProtocol::LegacyPrompt
    );
}
