use super::super::image::text_to_image_payload;
use crate::contracts::{ImageAspectRatio, ImageGenerationInput};

fn prompt_only(aspect_ratio: Option<ImageAspectRatio>) -> ImageGenerationInput {
    ImageGenerationInput {
        prompt: "a paper boat on a canal".to_string(),
        aspect_ratio,
        references: Vec::new(),
    }
}

/// A frame is the only geometry this route is asked for, so each of the five the
/// product offers has to reach the vendor's own `aspect_ratio` field.
#[test]
fn every_frame_reaches_the_vendor_as_its_own_string() {
    for ratio in ImageAspectRatio::ALL {
        let body = text_to_image_payload("openai/gpt-image-2.6-flare", &prompt_only(Some(ratio)))
            .expect("payload");
        assert_eq!(body["model"], "openai/gpt-image-2.6-flare");
        assert_eq!(body["prompt"], "a paper boat on a canal");
        assert_eq!(body["aspect_ratio"], ratio.as_str());
    }
}

#[test]
fn a_prompt_without_a_frame_is_refused() {
    let error = text_to_image_payload("openai/gpt-image-2.6-flare", &prompt_only(None))
        .expect_err("words alone have to carry the frame");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidRequest
    );
    assert_eq!(
        error.message,
        "A text-to-image request needs an aspect ratio"
    );
}

/// An edit is a different request, and `image_references` owns it, so nothing
/// that names a picture belongs in the prompt-only body.
#[test]
fn the_prompt_body_carries_no_picture_fields() {
    let body = text_to_image_payload(
        "google/gemini-3-pro-image",
        &prompt_only(Some(ImageAspectRatio::Widescreen)),
    )
    .expect("payload");
    assert_eq!(body["aspect_ratio"], "16:9");
    assert!(body.get("input_references").is_none());
    assert!(body.get("response_format").is_none());
}
