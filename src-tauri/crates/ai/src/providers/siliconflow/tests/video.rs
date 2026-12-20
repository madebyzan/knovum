use serde_json::{json, Value};

use super::super::video::request::{status_body, submission_payload};
use super::super::video::{parse_status, StatusResponse};
use crate::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoGenerationStatus, VideoTaskInput,
};

fn input(task: VideoTaskInput<MediaReference>) -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: "a paper kite over a field".to_string(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds: 9,
        task,
    }
}

fn location(label: &str) -> MediaReference {
    MediaReference::PublicUrl {
        url: format!("https://storage.example/{label}.png"),
    }
}

fn task_status(value: Value) -> VideoGenerationStatus {
    let job: StatusResponse = serde_json::from_value(value).expect("valid status payload");
    parse_status(job).expect("status")
}

#[test]
fn a_prompt_sends_the_frame_and_carries_no_pictures() {
    let body = submission_payload("MiniMaxAI/MiniMax-H3", &input(VideoTaskInput::TextToVideo))
        .expect("payload");
    assert_eq!(body["duration"], 9);
    assert_eq!(body["ratio"], "16:9");
    assert!(body.get("images").is_none());
    // Both are read by the API and ignored since 2026-11-10, so neither is sent.
    assert!(body.get("negative_prompt").is_none());
    assert!(body.get("image_size").is_none());
}

#[test]
fn a_first_frame_travels_in_images_with_a_role() {
    let body = submission_payload(
        "MiniMaxAI/MiniMax-H3",
        &input(VideoTaskInput::ImageToVideo {
            first_frame: location("first"),
        }),
    )
    .expect("payload");
    let images = body["images"].as_array().expect("images");
    assert_eq!(images.len(), 1);
    assert_eq!(images[0]["url"], "https://storage.example/first.png");
    assert_eq!(images[0]["role"], "first_frame");
    // A supplied picture decides the frame, so no ratio is claimed beside it.
    assert!(body.get("ratio").is_none());
}

#[test]
fn a_last_frame_is_the_second_role() {
    let body = submission_payload(
        "MiniMaxAI/MiniMax-H3",
        &input(VideoTaskInput::FirstLastFrame {
            first_frame: location("first"),
            last_frame: MediaReference::DataUri {
                uri: "data:image/png;base64,BBBB".to_string(),
            },
        }),
    )
    .expect("payload");
    let roles: Vec<&str> = body["images"]
        .as_array()
        .expect("images")
        .iter()
        .map(|image| image["role"].as_str().expect("role"))
        .collect();
    assert_eq!(roles, ["first_frame", "last_frame"]);
}

#[test]
fn a_reference_set_is_refused_rather_than_sent_as_a_frame() {
    let error = submission_payload(
        "MiniMaxAI/MiniMax-H3",
        &input(VideoTaskInput::ReferenceImages {
            images: vec![location("a"), location("b")],
        }),
    )
    .expect_err("`role` names clip ends only");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(error.message.contains("reference images"));
}

#[test]
fn polling_is_a_post_carrying_the_request_id() {
    let body = status_body("c13b5dd0-1");
    assert_eq!(body["requestId"], "c13b5dd0-1");
    assert_eq!(body.as_object().expect("object").len(), 1);
}

#[test]
fn the_published_statuses_map_onto_the_run_states() {
    assert!(matches!(
        task_status(json!({ "status": "InQueue" })),
        VideoGenerationStatus::Pending { .. }
    ));
    assert!(matches!(
        task_status(json!({ "status": "InProgress" })),
        VideoGenerationStatus::Processing { .. }
    ));
    assert!(
        matches!(task_status(json!({ "status": "Failed", "reason": "nsfw" })),
            VideoGenerationStatus::Failed { error_message } if error_message == "nsfw")
    );
}

#[test]
fn a_succeeded_job_reads_the_first_video_url() {
    let status = task_status(json!({
        "status": "Succeed",
        "results": { "videos": [{ "url": "https://cdn.example/a.mp4" }, { "url": "https://cdn.example/b.mp4" }] },
    }));
    assert!(matches!(
        status,
        VideoGenerationStatus::Succeeded { video_url } if video_url == "https://cdn.example/a.mp4"
    ));
}

#[test]
fn a_succeeded_job_without_a_url_and_an_unlisted_status_are_protocol_errors() {
    let job: StatusResponse = serde_json::from_value(json!({ "status": "Succeed" })).expect("job");
    assert_eq!(
        parse_status(job).expect_err("no url").code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );

    let job: StatusResponse = serde_json::from_value(json!({ "status": "Expired" })).expect("job");
    assert_eq!(
        parse_status(job).expect_err("unlisted").code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );
}
