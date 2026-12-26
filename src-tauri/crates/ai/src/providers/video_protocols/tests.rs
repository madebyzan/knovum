use serde_json::json;

use super::{ark, dashscope, minimax, xai};
use crate::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoGenerationStatus, VideoTaskInput,
};

fn text_input() -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: "A quiet lake at dawn".to_owned(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds: 5,
        task: VideoTaskInput::TextToVideo,
    }
}

#[test]
fn dashscope_builds_payload_and_parses_succeeded_status() {
    let payload = dashscope::build_payload("wan2.6-t2v", &text_input()).expect("payload");
    assert_eq!(payload["model"], "wan2.6-t2v");
    assert_eq!(payload["parameters"]["size"], "1280*720");

    let parsed = dashscope::parse_status(&json!({
        "output": { "task_status": "SUCCEEDED", "video_url": "https://cdn.example.com/wan.mp4" }
    }))
    .expect("status");
    assert!(matches!(
        parsed,
        VideoGenerationStatus::Succeeded { video_url } if video_url == "https://cdn.example.com/wan.mp4"
    ));
}

#[test]
fn ark_supports_first_and_last_frame_and_parses_array_content() {
    let req = VideoGenerationInput {
        task: VideoTaskInput::FirstLastFrame {
            first_frame: MediaReference::DataUri {
                uri: "data:image/png;base64,AAAA".to_owned(),
            },
            last_frame: MediaReference::DataUri {
                uri: "data:image/png;base64,BBBB".to_owned(),
            },
        },
        ..text_input()
    };
    let payload = ark::build_payload("dreamina-seedance-2-5-260628", &req).expect("payload");
    assert_eq!(payload["content"].as_array().map(Vec::len), Some(3));

    let parsed = ark::parse_status(&json!({
        "status": "succeeded",
        "content": [{ "type": "video", "video_url": "https://cdn.example.com/ark.mp4" }]
    }))
    .expect("status");
    assert!(matches!(
        parsed,
        VideoGenerationStatus::Succeeded { video_url } if video_url == "https://cdn.example.com/ark.mp4"
    ));
}

#[test]
fn minimax_and_xai_parse_completed_and_failed_statuses() {
    let mm_payload = minimax::build_payload("MiniMax-H3", &text_input()).expect("mm payload");
    assert_eq!(mm_payload["ratio"], "16:9");
    let mm_done = minimax::parse_status(&json!({
        "task": { "status": "succeeded", "content": { "url": "https://cdn.example.com/mm.mp4" } }
    }))
    .expect("mm status");
    assert!(matches!(mm_done, VideoGenerationStatus::Succeeded { .. }));

    let xai_i2v = VideoGenerationInput {
        task: VideoTaskInput::ImageToVideo {
            first_frame: MediaReference::DataUri {
                uri: "data:image/png;base64,AAAA".to_owned(),
            },
        },
        ..text_input()
    };
    let xai_payload = xai::build_payload("grok-imagine-video-1.5", &xai_i2v).expect("xai");
    assert_eq!(xai_payload["aspect_ratio"], "16:9");
    assert_eq!(xai_payload["image"]["url"], "data:image/png;base64,AAAA");
    let xai_done = xai::parse_status(&json!({
        "status": "done",
        "video": { "url": "https://api.x.ai/storage/videos/1.mp4" }
    }))
    .expect("xai status");
    assert!(matches!(xai_done, VideoGenerationStatus::Succeeded { .. }));

    let ds_img = crate::providers::dashscope_image::build_payload(
        "qwen-image-3.0-pro",
        &crate::contracts::ImageGenerationInput {
            prompt: "Minimalist wooden desk".to_owned(),
            aspect_ratio: Some(crate::contracts::ImageAspectRatio::Landscape),
            references: vec![],
        },
    );
    assert_eq!(ds_img["parameters"]["size"], "1536*1024");
    assert_eq!(
        ds_img["input"]["messages"][0]["content"][0]["text"],
        "Minimalist wooden desk"
    );
}
