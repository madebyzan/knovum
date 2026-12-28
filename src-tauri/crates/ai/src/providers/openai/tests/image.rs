use super::super::{
    chat_image::chat_image_payload,
    image::request::generation_payload,
    video::{submission_payload, video_content_url, video_status_url},
    OpenAiGatewayMode,
};
use crate::contracts::{
    ImageAspectRatio, ImageGenerationInput, MediaReference, VideoAspectRatio, VideoGenerationInput,
    VideoTaskInput,
};

fn prompt_only(aspect_ratio: Option<ImageAspectRatio>) -> ImageGenerationInput {
    ImageGenerationInput {
        prompt: "a harbour at first light".to_string(),
        aspect_ratio,
        resolution: None,
        quality: None,
        references: Vec::new(),
    }
}

#[test]
fn openai_images_sends_standard_gpt_size_menu_without_legacy_format_flag() {
    let expected = [
        (ImageAspectRatio::Square, "1024x1024"),
        (ImageAspectRatio::Landscape, "1536x1024"),
        (ImageAspectRatio::Portrait, "1024x1536"),
        (ImageAspectRatio::Widescreen, "1536x864"),
        (ImageAspectRatio::Vertical, "864x1536"),
    ];
    for (ratio, size) in expected {
        let body = generation_payload(
            OpenAiGatewayMode::Direct,
            "gpt-image-2.6",
            &prompt_only(Some(ratio)),
        )
        .expect("payload");
        assert_eq!(body["size"], size);
        assert!(body.get("response_format").is_none());
        assert!(body.get("resolution").is_none());
    }
    let managed = generation_payload(
        OpenAiGatewayMode::Managed,
        "gemini-3-pro-image",
        &ImageGenerationInput {
            resolution: Some("4K".to_string()),
            quality: Some("high".to_string()),
            ..prompt_only(Some(ImageAspectRatio::Widescreen))
        },
    )
    .expect("managed payload");
    assert_eq!(managed["size"], "1536x864");
    assert_eq!(managed["resolution"], "4K");
    assert_eq!(managed["quality"], "high");

    let direct_2k = generation_payload(
        OpenAiGatewayMode::Direct,
        "gpt-image-2.6",
        &ImageGenerationInput {
            resolution: Some("2K".to_string()),
            ..prompt_only(Some(ImageAspectRatio::Square))
        },
    )
    .expect("direct 2k payload");
    assert_eq!(direct_2k["size"], "2048x2048");
    assert!(direct_2k.get("resolution").is_none());
}

#[test]
fn prompt_without_aspect_ratio_is_refused() {
    let error = generation_payload(
        OpenAiGatewayMode::Direct,
        "gpt-image-2.6",
        &prompt_only(None),
    )
    .expect_err("words alone have to carry the frame");
    assert_eq!(
        error.code,
        knovum_foundation::app_error::AppErrorCode::InvalidRequest
    );
    assert_eq!(
        error.message,
        "A text-to-image request needs an aspect ratio"
    );
}

#[test]
fn openai_videos_builds_standard_submission_payload_and_validates_ids() {
    let req = VideoGenerationInput {
        prompt: "ocean waves at dusk".to_string(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds: 8,
        resolution: None,
        audio: None,
        task: VideoTaskInput::TextToVideo,
    };
    let direct_body = submission_payload(OpenAiGatewayMode::Direct, "sora-2", &req);
    assert_eq!(direct_body["model"], "sora-2");
    assert_eq!(direct_body["seconds"], "8");
    assert_eq!(direct_body["size"], "1280x720");
    assert!(direct_body.get("resolution").is_none());
    assert!(direct_body.get("audio").is_none());

    let direct_1080 = submission_payload(
        OpenAiGatewayMode::Direct,
        "sora-2-pro",
        &VideoGenerationInput {
            resolution: Some("1080p".to_string()),
            audio: Some(true),
            ..req.clone()
        },
    );
    assert_eq!(direct_1080["size"], "1792x1024");
    assert!(direct_1080.get("resolution").is_none());
    assert!(direct_1080.get("audio").is_none());

    let managed_body = submission_payload(
        OpenAiGatewayMode::Managed,
        "knovum/veo-3.1",
        &VideoGenerationInput {
            resolution: Some("1080p".to_string()),
            audio: Some(false),
            ..req
        },
    );
    assert_eq!(managed_body["size"], "1280x720");
    assert_eq!(managed_body["resolution"], "1080p");
    assert_eq!(managed_body["audio"], false);

    let status =
        video_status_url("https://api.openai.com/v1/", "video_abc-123").expect("status url");
    assert_eq!(
        status.as_str(),
        "https://api.openai.com/v1/videos/video_abc-123"
    );
    let content =
        video_content_url("https://api.knovum.app/v1/ai/", "video_abc-123").expect("content url");
    assert_eq!(
        content.as_str(),
        "https://api.knovum.app/v1/ai/videos/video_abc-123/content"
    );

    assert!(video_status_url("https://api.openai.com/v1/", "../evil").is_err());
    assert!(video_status_url("https://api.openai.com/v1/", "id?foo=bar").is_err());
}

#[test]
fn openai_chat_images_builds_standard_multimodal_payload() {
    let req = ImageGenerationInput {
        prompt: "restyle as watercolor".to_string(),
        aspect_ratio: Some(ImageAspectRatio::Widescreen),
        resolution: None,
        quality: None,
        references: vec![MediaReference::DataUri {
            uri: "data:image/png;base64,AAAA".to_string(),
        }],
    };
    let body = chat_image_payload("google/gemini-2.5-flash-image", &req);
    assert_eq!(body["modalities"], serde_json::json!(["image", "text"]));
    assert_eq!(body["image_config"]["aspect_ratio"], "16:9");
    let parts = body["messages"][0]["content"]
        .as_array()
        .expect("parts array");
    assert_eq!(parts.len(), 2);
    assert_eq!(parts[0]["type"], "text");
    assert_eq!(parts[1]["type"], "image_url");
    assert_eq!(parts[1]["image_url"]["url"], "data:image/png;base64,AAAA");
}
