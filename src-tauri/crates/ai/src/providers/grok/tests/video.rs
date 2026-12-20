use serde_json::{json, Value};

use super::*;
use crate::contracts::{MediaReference, VideoAspectRatio, VideoTaskInput};

fn input(task: VideoTaskInput<MediaReference>) -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: "a paper kite learning to swim".to_string(),
        aspect_ratio: VideoAspectRatio::Vertical,
        duration_seconds: 11,
        task,
    }
}

fn payload(model: &str, task: VideoTaskInput<MediaReference>) -> Value {
    generation_payload(model, &input(task)).expect("payload")
}

fn location(label: &str) -> MediaReference {
    MediaReference::DataUri {
        uri: format!("data:image/png;base64,{label}"),
    }
}

#[test]
fn a_prompt_sends_the_frame_and_no_picture_fields() {
    let body = payload("grok-imagine-video-1.5", VideoTaskInput::TextToVideo);
    assert_eq!(body["model"], "grok-imagine-video-1.5");
    assert_eq!(body["duration"], 11);
    assert_eq!(body["aspect_ratio"], "9:16");
    assert!(body.get("image").is_none());
    assert!(body.get("last_frame").is_none());
    assert!(body.get("reference_images").is_none());
}

#[test]
fn a_first_frame_travels_as_image_and_decides_the_shape() {
    let body = payload(
        "grok-imagine-video",
        VideoTaskInput::ImageToVideo {
            first_frame: location("AAAA"),
        },
    );
    assert_eq!(
        body["image"]["url"], "data:image/png;base64,AAAA",
        "the delivered form travels unchanged"
    );
    assert!(body.get("aspect_ratio").is_none());
}

#[test]
fn a_last_frame_travels_only_on_the_model_that_documents_it() {
    let body = payload(
        "grok-imagine-video-1.5",
        VideoTaskInput::FirstLastFrame {
            first_frame: location("AAAA"),
            last_frame: location("BBBB"),
        },
    );
    assert_eq!(body["image"]["url"], "data:image/png;base64,AAAA");
    assert_eq!(body["last_frame"]["url"], "data:image/png;base64,BBBB");

    for unsupported in ["grok-imagine-video", "grok-imagine-video-1.5-lite"] {
        let error = generation_payload(
            unsupported,
            &input(VideoTaskInput::FirstLastFrame {
                first_frame: location("AAAA"),
                last_frame: location("BBBB"),
            }),
        )
        .expect_err("no last-frame field on this model");
        assert_eq!(
            error.code,
            knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
        );
        assert!(error.message.contains("first and a last frame"));
    }
}

#[test]
fn a_reference_set_travels_whole_as_reference_images() {
    let body = payload(
        "grok-imagine-video",
        VideoTaskInput::ReferenceImages {
            images: vec![location("AAAA"), location("BBBB"), location("CCCC")],
        },
    );
    let urls: Vec<&str> = body["reference_images"]
        .as_array()
        .expect("reference_images")
        .iter()
        .map(|entry| entry["url"].as_str().expect("url"))
        .collect();
    assert_eq!(
        urls,
        [
            "data:image/png;base64,AAAA",
            "data:image/png;base64,BBBB",
            "data:image/png;base64,CCCC"
        ]
    );
    assert!(body.get("image").is_none());
}

fn job(value: serde_json::Value) -> JobStatusResponse {
    serde_json::from_value(value).expect("valid job payload")
}

#[test]
fn done_job_exposes_the_temporary_video_url() {
    let status = parse_status(job(json!({
        "status": "done",
        "video": { "url": "https://vidgen.x.ai/v1/videos/id/video.mp4" },
    })))
    .expect("done status");
    match status {
        VideoGenerationStatus::Succeeded { video_url } => {
            assert_eq!(video_url, "https://vidgen.x.ai/v1/videos/id/video.mp4")
        }
        other => panic!("unexpected status: {other:?}"),
    }
}

#[test]
fn done_job_without_video_is_a_protocol_error() {
    let error = parse_status(job(json!({ "status": "done" }))).unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );
}

#[test]
fn failed_job_carries_the_provider_message() {
    let status = parse_status(job(json!({
        "status": "failed",
        "error": { "code": "internal_error", "message": "generation failed" },
    })))
    .expect("failed status");
    assert!(matches!(
        status,
        VideoGenerationStatus::Failed { error_message } if error_message == "generation failed"
    ));
}

#[test]
fn expired_job_fails_with_a_default_message() {
    let status = parse_status(job(json!({ "status": "expired" }))).expect("expired status");
    assert!(matches!(
        status,
        VideoGenerationStatus::Failed { error_message } if error_message == "Grok video generation failed"
    ));
}

#[test]
fn pending_job_maps_to_the_polling_state() {
    assert!(matches!(
        parse_status(job(json!({ "status": "pending" }))).expect("status"),
        VideoGenerationStatus::Pending { .. }
    ));
}

#[test]
fn unknown_status_is_a_protocol_error() {
    let error = parse_status(job(json!({ "status": "cancelled" }))).unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );
}
