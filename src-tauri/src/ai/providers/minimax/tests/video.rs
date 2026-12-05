use crate::ai::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoTaskInput,
};
use crate::ai::providers::minimax::video_task;

use super::parse_status;

#[test]
fn recognizes_documented_waiting_states_and_rejects_unknown_status() {
    for status in ["Preparing", "Queueing"] {
        assert!(parse_status(status).is_ok());
    }
    let error = parse_status("WaitingForever").unwrap_err();
    assert_eq!(
        error.code,
        crate::foundation::app_error::AppErrorCode::InvalidResponse
    );
}

#[test]
fn a_prompt_is_the_whole_body() {
    let body = video_task::create("T2V-01-Director", &request(VideoTaskInput::TextToVideo))
        .expect("a prompt is a text-to-video task");
    assert_eq!(body["model"], "T2V-01-Director");
    assert_eq!(body["prompt"], "a cat walking");
    // MiniMax publishes no ratio field, and `duration` is a number of seconds.
    assert_eq!(body["duration"], 6);
    assert!(body.get("aspect_ratio").is_none(), "{body}");
    assert!(body.get("first_frame_image").is_none(), "{body}");
}

#[test]
fn a_first_frame_travels_as_first_frame_image() {
    let body = video_task::create(
        "MiniMax-Hailuo-02",
        &request(VideoTaskInput::ImageToVideo {
            first_frame: location("first"),
        }),
    )
    .expect("Hailuo-02 takes a first frame");
    assert_eq!(body["first_frame_image"], "https://storage.test/first.png");
    assert!(body.get("last_frame_image").is_none(), "{body}");
}

#[test]
fn the_two_frames_keep_their_names() {
    let body = video_task::create(
        "MiniMax-Hailuo-02",
        &request(VideoTaskInput::FirstLastFrame {
            first_frame: location("first"),
            last_frame: location("last"),
        }),
    )
    .expect("Hailuo-02 documents a last frame");
    assert_eq!(body["first_frame_image"], "https://storage.test/first.png");
    assert_eq!(body["last_frame_image"], "https://storage.test/last.png");
}

#[test]
fn a_reference_is_one_character_subject() {
    let body = video_task::create(
        "S2V-01",
        &request(VideoTaskInput::ReferenceImages {
            images: vec![location("subject")],
        }),
    )
    .expect("S2V-01 reads a subject reference");
    assert_eq!(body["subject_reference"][0]["type"], "character");
    assert_eq!(
        body["subject_reference"][0]["image"][0],
        "https://storage.test/subject.png"
    );
}

#[test]
fn a_second_subject_is_refused_rather_than_dropped() {
    let error = video_task::create(
        "S2V-01",
        &request(VideoTaskInput::ReferenceImages {
            images: vec![location("a"), location("b")],
        }),
    )
    .expect_err("the API documents one subject holding one picture");
    assert_eq!(
        error.code,
        crate::foundation::app_error::AppErrorCode::CapabilityNotSupported
    );
}

#[test]
fn an_inline_picture_is_sent_as_the_data_uri_the_api_documents() {
    let request = VideoGenerationInput {
        prompt: "a cat walking".to_string(),
        aspect_ratio: VideoAspectRatio::Square,
        duration_seconds: 10,
        task: VideoTaskInput::ImageToVideo {
            first_frame: MediaReference::DataUri {
                uri: "data:image/png;base64,QUJD".to_string(),
            },
        },
    };
    let body =
        video_task::create("MiniMax-Hailuo-02", &request).expect("a data URI is a documented form");
    assert_eq!(body["first_frame_image"], "data:image/png;base64,QUJD");
    assert_eq!(body["duration"], 10);
}

fn request(task: VideoTaskInput<MediaReference>) -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: "a cat walking".to_string(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds: 6,
        task,
    }
}

fn location(name: &str) -> MediaReference {
    MediaReference::PublicUrl {
        url: format!("https://storage.test/{name}.png"),
    }
}
