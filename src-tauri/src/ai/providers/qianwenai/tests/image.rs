use super::{build_reference_submission, build_text_submission};

#[test]
fn text_image_submissions_route_by_model_family() {
    let multimodal = build_text_submission("qwen-image-2.0-pro", "mountain sunrise", "16:9");
    assert_eq!(
        multimodal.path,
        "services/aigc/multimodal-generation/generation"
    );
    assert!(!multimodal.async_header);
    assert_eq!(
        multimodal.body["input"]["messages"][0]["content"][0]["text"],
        "mountain sunrise"
    );
    assert_eq!(multimodal.body["parameters"]["size"], "1920*1080");

    let async_wan = build_text_submission("wan2.7-image-pro", "studio lamp", "1:1");
    assert_eq!(async_wan.path, "services/aigc/image-generation/generation");
    assert!(async_wan.async_header);
    assert_eq!(async_wan.body["parameters"]["size"], "1328*1328");

    let async_qwen3 = build_text_submission("qwen-image-3.0-pro", "editorial poster", "3:4");
    assert_eq!(
        async_qwen3.path,
        "services/aigc/image-generation/generation"
    );
    assert!(async_qwen3.async_header);

    let legacy_wan = build_text_submission("wan2.5-t2i-preview", "misty forest", "3:2");
    assert_eq!(legacy_wan.path, "services/aigc/text2image/image-synthesis");
    assert!(legacy_wan.async_header);
    assert_eq!(legacy_wan.body["input"]["prompt"], "misty forest");
}

#[test]
fn reference_image_submissions_preserve_reference_and_prompt() {
    let qwen2 = build_reference_submission("qwen-image-2.0-pro", "https://cdn/a.png", "warm tone");
    assert_eq!(qwen2.path, "services/aigc/multimodal-generation/generation");
    assert!(!qwen2.async_header);
    assert_eq!(
        qwen2.body["input"]["messages"][0]["content"][0]["image"],
        "https://cdn/a.png"
    );

    let wan27 = build_reference_submission("wan2.7-image-pro", "https://cdn/b.png", "remove cup");
    assert_eq!(wan27.path, "services/aigc/image-generation/generation");
    assert!(wan27.async_header);
}
