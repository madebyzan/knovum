//! One test per input mode: the `input[]` blocks, the task named for the mode,
//! and the `response_format` the request asked for.

use serde_json::Value;

use super::{payload, payload_at, pixels, request, task_of, MODEL};
use crate::contracts::{MediaReference, VideoAspectRatio, VideoTaskInput};
use crate::providers::gemini::video::request::submission_payload;

fn blocks(body: &Value) -> &[Value] {
    body["input"].as_array().expect("input").as_slice()
}

fn frames() -> VideoTaskInput<MediaReference> {
    VideoTaskInput::FirstLastFrame {
        first_frame: pixels("AAAA"),
        last_frame: pixels("BBBB"),
    }
}

#[test]
fn a_prompt_alone_asks_for_the_text_to_video_task() {
    let body = payload(VideoTaskInput::TextToVideo);
    // An interaction is a resource, not a `models/<id>` verb, so the model
    // travels in the body.
    assert_eq!(body["model"], MODEL);
    assert_eq!(blocks(&body).len(), 1);
    assert_eq!(blocks(&body)[0]["type"], "text");
    assert_eq!(blocks(&body)[0]["text"], "a lighthouse in fog");
    assert_eq!(task_of(&body), "text_to_video");

    let format = &body["response_format"];
    assert_eq!(format["type"], "video");
    assert_eq!(format["aspect_ratio"], "16:9");
    assert_eq!(format["resolution"], "720p");
    assert_eq!(format["duration"], 10);
    assert_eq!(format["delivery"], "inline");
    assert_eq!(body["background"], true);
    assert_eq!(body["store"], false);
}

#[test]
fn a_first_frame_is_the_one_picture_block_of_the_image_task() {
    let body = payload(VideoTaskInput::ImageToVideo {
        first_frame: pixels("AAAA"),
    });
    assert_eq!(task_of(&body), "image_to_video");
    assert_eq!(blocks(&body).len(), 2);
    assert_eq!(blocks(&body)[1]["type"], "image");
    assert_eq!(blocks(&body)[1]["data"], "AAAA");
    assert_eq!(blocks(&body)[1]["mime_type"], "image/png");
    assert!(blocks(&body)[1].get("uri").is_none());
}

#[test]
fn a_last_frame_follows_the_first_one_in_order() {
    let body = payload(frames());
    // Interpolation is the image task with both ends pinned, so the order of the
    // two blocks is what says which end is which.
    assert_eq!(task_of(&body), "image_to_video");
    assert_eq!(blocks(&body).len(), 3);
    assert_eq!(blocks(&body)[1]["data"], "AAAA");
    assert_eq!(blocks(&body)[2]["data"], "BBBB");
    assert_eq!(body["response_format"]["duration"], 10);
}

#[test]
fn a_reference_set_travels_whole_as_the_reference_task() {
    let body = payload(VideoTaskInput::ReferenceImages {
        images: vec![pixels("AAAA"), pixels("BBBB"), pixels("CCCC")],
    });
    assert_eq!(task_of(&body), "reference_to_video");
    let pictures = &blocks(&body)[1..];
    assert!(pictures.iter().all(|block| block["type"] == "image"));
    let carried: Vec<&str> = pictures
        .iter()
        .map(|block| block["data"].as_str().expect("pixels"))
        .collect();
    assert_eq!(carried, ["AAAA", "BBBB", "CCCC"]);
}

#[test]
fn a_published_url_picture_travels_as_a_uri_block() {
    let body = payload(VideoTaskInput::ImageToVideo {
        first_frame: MediaReference::PublicUrl {
            url: "https://objects.example/space/a.png".to_string(),
        },
    });
    assert_eq!(
        blocks(&body)[1]["uri"],
        "https://objects.example/space/a.png"
    );
    assert!(blocks(&body)[1].get("data").is_none());
}

#[test]
fn a_square_frame_is_refused_because_the_api_publishes_two() {
    let error = submission_payload(
        MODEL,
        &request(10, VideoAspectRatio::Square, VideoTaskInput::TextToVideo),
    )
    .expect_err("a 1:1 clip is not something this API answers");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(error.message.contains("1:1"), "{error:?}");
}

#[test]
fn a_long_interpolation_is_refused_rather_than_shortened() {
    let error = submission_payload(MODEL, &request(15, VideoAspectRatio::Widescreen, frames()))
        .expect_err("interpolation runs 3-10 s");
    assert_eq!(
        error.code,
        knovum_foundation_core::app_error::AppErrorCode::CapabilityNotSupported
    );
    assert!(
        error
            .message
            .contains("generating a video from a first and a last frame"),
        "{error:?}"
    );
    // The refusal is about the length, not the mode: the same frames at a length
    // interpolation has do submit, and a longer clip is expressible with one end
    // pinned, so its length travels untouched.
    assert_eq!(task_of(&payload(frames())), "image_to_video");
    let one_frame = payload_at(
        15,
        VideoTaskInput::ImageToVideo {
            first_frame: pixels("AAAA"),
        },
    );
    assert_eq!(one_frame["response_format"]["duration"], 15);
}
