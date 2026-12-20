use serde_json::{json, Value};

use super::super::video::request::submission_payload;
use super::super::video::{parse_status, JobStatusResponse};
use crate::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoGenerationStatus, VideoTaskInput,
};

fn input(task: VideoTaskInput<MediaReference>) -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: "a kite learning to swim".to_string(),
        aspect_ratio: VideoAspectRatio::Vertical,
        duration_seconds: 11,
        task,
    }
}

/// A delivered reference, inline.
fn location(label: &str) -> MediaReference {
    MediaReference::DataUri {
        uri: format!("data:image/png;base64,{label}"),
    }
}

fn job(value: Value) -> JobStatusResponse {
    serde_json::from_value(value).expect("valid job payload")
}

#[test]
fn a_prompt_alone_sends_the_frame_and_no_picture_fields() {
    let body =
        submission_payload("google/veo-3.1", &input(VideoTaskInput::TextToVideo)).expect("payload");
    assert_eq!(body["model"], "google/veo-3.1");
    assert_eq!(body["prompt"], "a kite learning to swim");
    // A number of whole seconds, inside the lengths the catalog published.
    assert_eq!(body["duration"], 11);
    assert_eq!(body["aspect_ratio"], "9:16");
    assert!(body.get("frame_images").is_none());
}

#[test]
fn a_first_frame_travels_labelled_in_frame_images() {
    let body = submission_payload(
        "google/veo-3.1",
        &input(VideoTaskInput::ImageToVideo {
            first_frame: location("AAAA"),
        }),
    )
    .expect("payload");
    let frames = body["frame_images"].as_array().expect("frame_images");
    assert_eq!(frames.len(), 1);
    assert_eq!(frames[0]["type"], "image_url");
    assert_eq!(frames[0]["frame_type"], "first_frame");
    assert_eq!(
        frames[0]["image_url"]["url"], "data:image/png;base64,AAAA",
        "the delivered form travels unchanged"
    );
}

#[test]
fn a_last_frame_is_the_second_labelled_item() {
    let public = MediaReference::PublicUrl {
        url: "https://storage.example/last.png".to_string(),
    };
    let body = submission_payload(
        "alibaba/wan-3.0",
        &input(VideoTaskInput::FirstLastFrame {
            first_frame: location("AAAA"),
            last_frame: public,
        }),
    )
    .expect("payload");
    let frames = body["frame_images"].as_array().expect("frame_images");
    let roles: Vec<&str> = frames
        .iter()
        .map(|frame| frame["frame_type"].as_str().expect("frame_type"))
        .collect();
    assert_eq!(roles, ["first_frame", "last_frame"]);
    assert_eq!(
        frames[1]["image_url"]["url"],
        "https://storage.example/last.png"
    );
}

#[test]
fn a_reference_set_steers_the_clip_without_pinning_either_end() {
    let body = submission_payload(
        "google/veo-3.1",
        &input(VideoTaskInput::ReferenceImages {
            images: vec![location("AAAA"), location("BBBB")],
        }),
    )
    .expect("the route documents input_references");
    // A reference is not a frame: no `frame_type`, and none of the set is
    // dropped to fit a field that only pins one end of the clip.
    assert_eq!(body.get("frame_images"), None);
    assert_eq!(
        body["input_references"],
        json!([
            { "type": "image_url", "image_url": { "url": location("AAAA").as_location() } },
            { "type": "image_url", "image_url": { "url": location("BBBB").as_location() } },
        ])
    );
}

#[test]
fn completed_job_prefers_unsigned_content_url() {
    let status = parse_status(job(json!({
        "status": "completed",
        "unsigned_urls": ["https://openrouter.ai/api/v1/videos/id-1/content?index=0"],
        "urls": ["https://cdn.example/video.mp4"],
    })))
    .expect("completed status");
    match status {
        VideoGenerationStatus::Succeeded { video_url } => assert_eq!(
            video_url,
            "https://openrouter.ai/api/v1/videos/id-1/content?index=0"
        ),
        other => panic!("unexpected status: {other:?}"),
    }
}

#[test]
fn completed_job_falls_back_to_signed_url() {
    let status = parse_status(job(json!({
        "status": "completed",
        "urls": ["https://cdn.example/video.mp4"],
    })))
    .expect("completed status");
    assert!(matches!(
        status,
        VideoGenerationStatus::Succeeded { video_url } if video_url == "https://cdn.example/video.mp4"
    ));
}

#[test]
fn failed_job_reads_object_and_string_errors() {
    let from_object = parse_status(job(json!({
        "status": "failed",
        "error": { "code": "provider_error", "message": "upstream refused" },
    })))
    .expect("failed status");
    assert!(matches!(
        from_object,
        VideoGenerationStatus::Failed { error_message } if error_message == "upstream refused"
    ));

    let from_string = parse_status(job(json!({
        "status": "failed",
        "error": "billing limit reached",
    })))
    .expect("failed status");
    assert!(matches!(
        from_string,
        VideoGenerationStatus::Failed { error_message } if error_message == "billing limit reached"
    ));
}

#[test]
fn in_flight_statuses_map_to_polling_states() {
    assert!(matches!(
        parse_status(job(json!({ "status": "pending" }))).expect("status"),
        VideoGenerationStatus::Pending { .. }
    ));
    assert!(matches!(
        parse_status(job(json!({ "status": "in_progress" }))).expect("status"),
        VideoGenerationStatus::Processing { .. }
    ));
}

#[test]
fn unknown_status_is_a_protocol_error() {
    let error = parse_status(job(json!({ "status": "expired" }))).expect_err("unknown status");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );
}
