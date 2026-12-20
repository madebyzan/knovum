use serde_json::{json, Value};

use super::super::video::request::submission_payload;
use super::super::video::{parse_status, TogetherVideoJob};
use crate::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoGenerationStatus, VideoTaskInput,
};

fn input(
    task: VideoTaskInput<MediaReference>,
    aspect_ratio: VideoAspectRatio,
) -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: "a ferry leaving in fog".to_string(),
        aspect_ratio,
        duration_seconds: 9,
        task,
    }
}

fn location(label: &str) -> MediaReference {
    MediaReference::PublicUrl {
        url: format!("https://storage.example/{label}.png"),
    }
}

fn job(value: Value) -> TogetherVideoJob {
    serde_json::from_value(value).expect("valid job payload")
}

#[test]
fn a_prompt_states_its_length_as_a_string_and_its_frame_as_pixels() {
    let body = submission_payload(
        "minimax/video-01-director",
        &input(VideoTaskInput::TextToVideo, VideoAspectRatio::Widescreen),
    );
    // `seconds` is a string on this API, not a number.
    assert_eq!(body["seconds"], "9");
    assert_eq!(body["width"], 1280);
    assert_eq!(body["height"], 720);
    assert!(body.get("media").is_none());
}

#[test]
fn the_wan_line_is_told_its_frame_by_ratio_alone() {
    let body = submission_payload(
        "Wan-AI/wan2.7-t2v",
        &input(VideoTaskInput::TextToVideo, VideoAspectRatio::Vertical),
    );
    assert_eq!(body["ratio"], "9:16");
    assert!(body.get("width").is_none());
    assert!(body.get("height").is_none());
    // The contract carries a frame rather than a pixel budget, so the vendor's
    // documented resolution default stands.
    assert!(body.get("resolution").is_none());

    // Seedance 2.5 rejects every size field the other two lines read.
    let seedance = submission_payload(
        "ByteDance/Seedance-2.5",
        &input(VideoTaskInput::TextToVideo, VideoAspectRatio::Square),
    );
    for field in ["ratio", "width", "height", "resolution"] {
        assert!(
            seedance.get(field).is_none(),
            "Seedance 2.5 rejects {field}"
        );
    }
}

#[test]
fn a_first_frame_is_a_labelled_item_inside_media() {
    let body = submission_payload(
        "Wan-AI/wan2.7-i2v",
        &input(
            VideoTaskInput::ImageToVideo {
                first_frame: location("first"),
            },
            VideoAspectRatio::Widescreen,
        ),
    );
    let frames = body["media"]["frame_images"]
        .as_array()
        .expect("frame_images");
    assert_eq!(frames.len(), 1);
    assert_eq!(
        frames[0]["input_image"],
        "https://storage.example/first.png"
    );
    assert_eq!(frames[0]["frame"], "first");
}

#[test]
fn a_last_frame_is_a_second_labelled_item() {
    let body = submission_payload(
        "Wan-AI/wan2.7-i2v",
        &input(
            VideoTaskInput::FirstLastFrame {
                first_frame: location("first"),
                last_frame: MediaReference::DataUri {
                    uri: "data:image/png;base64,BBBB".to_string(),
                },
            },
            VideoAspectRatio::Widescreen,
        ),
    );
    let frames = body["media"]["frame_images"]
        .as_array()
        .expect("frame_images");
    let labels: Vec<&str> = frames
        .iter()
        .map(|frame| frame["frame"].as_str().expect("frame"))
        .collect();
    assert_eq!(labels, ["first", "last"]);
    assert_eq!(
        frames[1]["input_image"], "data:image/png;base64,BBBB",
        "the delivered form travels unchanged"
    );
}

#[test]
fn a_reference_set_travels_whole_as_reference_images() {
    let body = submission_payload(
        "Wan-AI/wan2.7-r2v",
        &input(
            VideoTaskInput::ReferenceImages {
                images: vec![location("a"), location("b"), location("c")],
            },
            VideoAspectRatio::Widescreen,
        ),
    );
    let media = body["media"].as_object().expect("media");
    // Keyframes are the wrong field for a reference set: `wan2.7-r2v` rejects it.
    assert!(media.contains_key("reference_images"));
    assert!(!media.contains_key("frame_images"));
    let references = body["media"]["reference_images"]
        .as_array()
        .expect("reference_images");
    let urls: Vec<&str> = references
        .iter()
        .map(|url| url.as_str().expect("url"))
        .collect();
    assert_eq!(
        urls,
        [
            "https://storage.example/a.png",
            "https://storage.example/b.png",
            "https://storage.example/c.png"
        ]
    );
}

#[test]
fn the_published_statuses_map_onto_the_run_states() {
    assert!(matches!(
        parse_status(job(json!({ "status": "queued" }))).expect("status"),
        VideoGenerationStatus::Pending { .. }
    ));
    assert!(matches!(
        parse_status(job(json!({ "status": "in_progress" }))).expect("status"),
        VideoGenerationStatus::Processing { .. }
    ));
    let cancelled = parse_status(job(json!({ "status": "cancelled" }))).expect("status");
    assert!(matches!(cancelled, VideoGenerationStatus::Failed { .. }));
    let failed = parse_status(job(json!({
        "status": "failed",
        "error": { "code": "unsupportedParameter", "message": "width is not supported" },
    })))
    .expect("status");
    assert!(matches!(
        failed,
        VideoGenerationStatus::Failed { error_message } if error_message == "width is not supported"
    ));
}

#[test]
fn a_completed_job_without_a_url_and_an_unlisted_status_are_protocol_errors() {
    let error = parse_status(job(json!({ "status": "completed" }))).expect_err("no url");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );

    let error = parse_status(job(json!({ "status": "expired" }))).expect_err("unlisted");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse
    );
}
