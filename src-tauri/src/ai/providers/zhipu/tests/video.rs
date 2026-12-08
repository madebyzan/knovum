use super::{build_request, parse_status};
use crate::ai::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoTaskInput,
};

#[test]
fn unknown_status_is_an_invalid_response() {
    let error = parse_status("QUEUED", &serde_json::json!({})).unwrap_err();
    assert_eq!(
        error.code,
        crate::foundation::app_error::AppErrorCode::InvalidResponse
    );
}

#[test]
fn cogvideox_3_serializes_size_duration_and_keyframes() {
    let req = VideoGenerationInput {
        prompt: "slow pan".into(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds: 10,
        task: VideoTaskInput::FirstLastFrame {
            first_frame: MediaReference::PublicUrl {
                url: "https://example.com/start.png".into(),
            },
            last_frame: MediaReference::PublicUrl {
                url: "https://example.com/end.png".into(),
            },
        },
    };
    let payload = build_request("cogvideox-3", &req).expect("cogvideox-3 payload");
    assert_eq!(payload["size"], "1280x720");
    assert_eq!(payload["duration"], 10);
    assert_eq!(
        payload["image_url"],
        serde_json::json!([
            "https://example.com/start.png",
            "https://example.com/end.png"
        ])
    );
}

#[test]
fn cogvideox_2_omits_duration_and_keeps_size() {
    let req = VideoGenerationInput {
        prompt: "walk".into(),
        aspect_ratio: VideoAspectRatio::Vertical,
        duration_seconds: 5,
        task: VideoTaskInput::TextToVideo,
    };
    let payload = build_request("cogvideox-2", &req).expect("cogvideox-2 payload");
    assert_eq!(payload["size"], "720x1280");
    assert!(payload.get("duration").is_none());
    assert!(payload.get("image_url").is_none());
}
