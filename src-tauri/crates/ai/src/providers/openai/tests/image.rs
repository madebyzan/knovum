use super::super::image::request::generation_payload;
use crate::contracts::{ImageAspectRatio, ImageGenerationInput};

fn prompt_only(aspect_ratio: Option<ImageAspectRatio>) -> ImageGenerationInput {
    ImageGenerationInput {
        prompt: "a harbour at first light".to_string(),
        aspect_ratio,
        references: Vec::new(),
    }
}

fn body(provider: &str, aspect_ratio: ImageAspectRatio) -> serde_json::Value {
    generation_payload(provider, "a-model", &prompt_only(Some(aspect_ratio))).expect("payload")
}

/// Every frame has to land on a size the live GPT image line publishes: the
/// three on its menu, and for the two wider frames a pair from the arbitrary
/// sizes `gpt-image-2` and later accept.
#[test]
fn openai_sends_its_own_size_menu_and_no_legacy_format_flag() {
    let expected = [
        (ImageAspectRatio::Square, "1024x1024"),
        (ImageAspectRatio::Landscape, "1536x1024"),
        (ImageAspectRatio::Portrait, "1024x1536"),
        (ImageAspectRatio::Widescreen, "1536x864"),
        (ImageAspectRatio::Vertical, "864x1536"),
    ];
    for (ratio, size) in expected {
        let body = body("openai", ratio);
        assert_eq!(body["size"], size);
        // `response_format` is a DALL-E-era knob: GPT image models reject it and
        // always answer base64.
        assert!(body.get("response_format").is_none());
    }
}

#[test]
fn siliconflow_reads_the_pixel_string_under_both_field_names() {
    let body = body("siliconflow", ImageAspectRatio::Portrait);
    assert_eq!(body["size"], "768x1344");
    assert_eq!(body["image_size"], "768x1344");
}

#[test]
fn together_reads_the_two_numbers_apart() {
    let body = body("together", ImageAspectRatio::Widescreen);
    assert_eq!(body["width"], 1344);
    assert_eq!(body["height"], 768);
    for edge in [1344, 768] {
        assert_eq!(edge % 8, 0, "Together asks for multiples of eight");
    }
}

#[test]
fn grok_is_asked_for_a_frame_rather_than_pixels() {
    let body = body("grok", ImageAspectRatio::Square);
    assert_eq!(body["aspect_ratio"], "1:1");
    assert_eq!(body["response_format"], "b64_json");
    for field in ["size", "image_size", "width", "height"] {
        assert!(body.get(field).is_none(), "xAI rejects pixel dimensions");
    }
}

#[test]
fn a_vendor_with_no_size_menu_keeps_the_generic_one() {
    let body = body("zhipu", ImageAspectRatio::Landscape);
    assert_eq!(body["size"], "1344x768");
    assert!(body.get("image_size").is_none());
}

#[test]
fn a_prompt_without_a_frame_is_refused() {
    let error = generation_payload("openai", "gpt-image-2.6-flare", &prompt_only(None))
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
