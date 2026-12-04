//! The QianwenAI video adapter: its own task-status mapping, and proof that the
//! mirror posts the shared DashScope protocol rather than a second copy of it.

use super::parse_video_status;
use crate::ai::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoGenerationStatus, VideoTaskInput,
};
use crate::ai::providers::dashscope::protocol::{create_wan_request, WanOutput};

fn task_output(status: &str, video_url: Option<&str>) -> WanOutput {
    WanOutput {
        task_id: "task-1".into(),
        task_status: status.into(),
        video_url: video_url.map(str::to_owned),
        code: Some("InvalidParameter".into()),
        message: Some("bad ratio".into()),
    }
}

#[test]
fn parses_pending_running_succeeded_and_failed_video_statuses() {
    assert!(matches!(
        parse_video_status(task_output("PENDING", None)).unwrap(),
        VideoGenerationStatus::Pending { .. }
    ));
    assert!(matches!(
        parse_video_status(task_output("RUNNING", None)).unwrap(),
        VideoGenerationStatus::Processing { .. }
    ));
    assert!(matches!(
        parse_video_status(task_output("SUCCEEDED", Some("https://cdn/out.mp4"))).unwrap(),
        VideoGenerationStatus::Succeeded { video_url } if video_url == "https://cdn/out.mp4"
    ));
    assert!(matches!(
        parse_video_status(task_output("FAILED", None)).unwrap(),
        VideoGenerationStatus::Failed { error_message } if error_message.contains("Qianwen AI")
    ));
}

#[test]
fn a_succeeded_task_without_a_video_url_is_an_empty_response() {
    let error = parse_video_status(task_output("SUCCEEDED", None)).unwrap_err();
    assert_eq!(
        error.code,
        crate::foundation::app_error::AppErrorCode::EmptyResponse
    );
}

#[test]
fn the_mirror_posts_the_keyframe_protocol_to_its_own_documented_path() {
    let input = VideoGenerationInput {
        prompt: "the lantern goes out".to_owned(),
        aspect_ratio: VideoAspectRatio::Vertical,
        duration_seconds: 5,
        task: VideoTaskInput::FirstLastFrame {
            first_frame: MediaReference::PublicUrl {
                url: "https://cdn.example/first.png".to_owned(),
            },
            last_frame: MediaReference::DataUri {
                uri: "data:image/png;base64,c2Vjb25k".to_owned(),
            },
        },
    };
    let submission = create_wan_request("wanx2.1-kf2v-plus", &input).expect("a documented request");
    assert_eq!(submission.path, "services/aigc/image2video/video-synthesis");
    let body = serde_json::to_value(&submission.request).expect("request serializes");
    assert_eq!(body["model"], "wanx2.1-kf2v-plus");
    assert_eq!(
        body["input"]["first_frame_url"],
        "https://cdn.example/first.png"
    );
    assert_eq!(
        body["input"]["last_frame_url"],
        "data:image/png;base64,c2Vjb25k"
    );
    assert_eq!(body["parameters"]["resolution"], "720P");
    assert_eq!(body["parameters"]["duration"], 5);
}

#[test]
fn the_mirror_posts_the_unified_protocol_with_its_typed_media() {
    let input = VideoGenerationInput {
        prompt: "Image 1 turns to Image 2".to_owned(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds: 8,
        task: VideoTaskInput::ReferenceImages {
            images: vec![
                MediaReference::PublicUrl {
                    url: "https://cdn.example/one.png".to_owned(),
                },
                MediaReference::PublicUrl {
                    url: "https://cdn.example/two.png".to_owned(),
                },
            ],
        },
    };
    let submission = create_wan_request("wan3.0-video", &input).expect("a documented request");
    assert_eq!(
        submission.path,
        "services/aigc/video-generation/video-synthesis"
    );
    let body = serde_json::to_value(&submission.request).expect("request serializes");
    assert_eq!(body["input"]["media"][0]["type"], "reference_image");
    assert_eq!(
        body["input"]["media"][1]["url"],
        "https://cdn.example/two.png"
    );
    assert_eq!(body["parameters"]["ratio"], "16:9");
    assert_eq!(body["parameters"]["duration"], 8);
}
