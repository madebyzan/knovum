use super::{build_video_payload, parse_video_status, VideoTaskOutput};
use crate::ai::contracts::VideoGenerationStatus;

#[test]
fn video_payload_serializes_parameters_and_ordered_references() {
    let refs = vec![
        "data:image/png;base64,first".to_owned(),
        "data:image/jpeg;base64,second".to_owned(),
    ];
    let payload = build_video_payload("wan3.0-video", "camera pan", "16:9", 5, &refs);
    let value = serde_json::to_value(payload).expect("payload serializes");
    assert_eq!(value["model"], "wan3.0-video");
    assert_eq!(value["parameters"]["resolution"], "720P");
    assert_eq!(value["parameters"]["ratio"], "16:9");
    assert_eq!(value["parameters"]["duration"], 5);
    assert_eq!(value["parameters"]["watermark"], false);
    assert_eq!(value["input"]["media"][0]["type"], "reference_image");
    assert_eq!(value["input"]["media"][1]["url"], refs[1]);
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
        parse_video_status(output("PENDING", None)).unwrap(),
        VideoGenerationStatus::Pending { .. }
    ));
    assert!(matches!(
        parse_video_status(output("RUNNING", None)).unwrap(),
        VideoGenerationStatus::Processing { .. }
    ));
    assert!(matches!(
        parse_video_status(output("SUCCEEDED", Some("https://cdn/out.mp4"))).unwrap(),
        VideoGenerationStatus::Succeeded { video_url } if video_url == "https://cdn/out.mp4"
    ));
    assert!(matches!(
        parse_video_status(output("FAILED", None)).unwrap(),
        VideoGenerationStatus::Failed { error_message } if error_message.contains("Qianwen AI")
    ));
}
