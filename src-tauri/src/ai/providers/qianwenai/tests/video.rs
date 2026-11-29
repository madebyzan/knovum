use super::{build_video_payload, parse_status, VideoTaskOutput};
use crate::ai::contracts::{VideoGenerationStatus, VideoTaskInput};

#[test]
fn video_payload_preserves_semantic_roles_and_adaptive_image_ratio() {
    let references = VideoTaskInput::ReferenceImages {
        images: vec![
            "data:image/png;base64,first".into(),
            "data:image/jpeg;base64,second".into(),
        ],
    };
    let payload = build_video_payload("wan3.0-video", "reference image 1", "16:9", 5, &references);
    let value = serde_json::to_value(payload).expect("payload serializes");
    assert_eq!(value["model"], "wan3.0-video");
    assert_eq!(value["parameters"]["resolution"], "720P");
    assert_eq!(value["parameters"]["ratio"], "16:9");
    assert_eq!(value["parameters"]["duration"], 5);
    assert_eq!(value["parameters"]["watermark"], false);
    assert_eq!(value["input"]["media"][0]["type"], "reference_image");
    assert_eq!(
        value["input"]["media"][1]["url"],
        "data:image/jpeg;base64,second"
    );

    let first_frame = VideoTaskInput::ImageToVideo {
        image: "https://cdn.example/image.png".into(),
    };
    let payload = build_video_payload("wan3.0-video-prime", "animate", "4:3", 8, &first_frame);
    let value = serde_json::to_value(payload).expect("payload serializes");
    assert_eq!(value["parameters"]["ratio"], "adaptive");
    assert_eq!(value["input"]["media"][0]["type"], "first_frame");
}

#[test]
fn parses_pending_running_succeeded_and_failed_video_statuses() {
    let output = |status: &str, url: Option<&str>| VideoTaskOutput {
        task_id: "task-1".into(),
        task_status: status.into(),
        video_url: url.map(str::to_owned),
        code: Some("InvalidParameter".into()),
        message: Some("bad ratio".into()),
    };
    assert!(matches!(
        parse_status(output("PENDING", None)).unwrap(),
        VideoGenerationStatus::Pending { .. }
    ));
    assert!(matches!(
        parse_status(output("RUNNING", None)).unwrap(),
        VideoGenerationStatus::Processing { .. }
    ));
    assert!(matches!(
        parse_status(output("SUCCEEDED", Some("https://cdn/out.mp4"))).unwrap(),
        VideoGenerationStatus::Succeeded { video_url } if video_url == "https://cdn/out.mp4"
    ));
    assert!(matches!(
        parse_status(output("FAILED", None)).unwrap(),
        VideoGenerationStatus::Failed { error_message } if error_message.contains("Qianwen AI")
    ));
}
