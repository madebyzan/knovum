use crate::ai::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoTaskInput,
};
use crate::ai::providers::kling::video_task;

use super::parse_status;

#[test]
fn recognizes_processing_and_rejects_unknown_status() {
    assert!(parse_status("processing", &serde_json::json!({})).is_ok());
    let error = parse_status("paused", &serde_json::json!({})).unwrap_err();
    assert_eq!(
        error.code,
        crate::foundation::app_error::AppErrorCode::InvalidResponse
    );
}

#[test]
fn text_to_video_sends_the_frame_and_the_string_duration() {
    let (action, body) = video_task::create("kling-v3", &request(VideoTaskInput::TextToVideo))
        .expect("a text-to-video task is expressible");
    assert_eq!(action, "text2video");
    assert_eq!(body["model_name"], "kling-v3");
    assert_eq!(body["prompt"], "a cat walking");
    assert_eq!(body["aspect_ratio"], "16:9");
    assert_eq!(body["duration"], "5");
    assert!(body.get("image").is_none(), "{body}");
}

#[test]
fn first_frame_travels_as_image_and_the_last_frame_as_image_tail() {
    let (action, body) = video_task::create(
        "kling-v2-5-turbo",
        &request(VideoTaskInput::FirstLastFrame {
            first_frame: picture("first"),
            last_frame: picture("last"),
        }),
    )
    .expect("image2video takes both frames");
    assert_eq!(action, "image2video");
    assert_eq!(body["image"], "https://storage.test/first.png");
    assert_eq!(body["image_tail"], "https://storage.test/last.png");
    // image2video publishes no ratio: the clip is built on the frame it is given.
    assert!(body.get("aspect_ratio").is_none(), "{body}");
}

#[test]
fn one_picture_is_a_first_frame_and_not_a_list() {
    let (_, body) = video_task::create(
        "kling-v3",
        &request(VideoTaskInput::ImageToVideo {
            first_frame: picture("first"),
        }),
    )
    .expect("image2video takes a first frame");
    assert_eq!(body["image"], "https://storage.test/first.png");
    assert!(body.get("image_tail").is_none(), "{body}");
    assert!(body.get("image_list").is_none(), "{body}");
}

#[test]
fn classic_models_refuse_a_reference_list_instead_of_dropping_it() {
    let error = video_task::create(
        "kling-v3",
        &request(VideoTaskInput::ReferenceImages {
            images: vec![picture("a"), picture("b")],
        }),
    )
    .expect_err("text2video and image2video publish no reference-list field");
    assert_eq!(
        error.code,
        crate::foundation::app_error::AppErrorCode::CapabilityNotSupported
    );
}

#[test]
fn omni_models_send_every_picture_in_one_image_list_and_keeps_their_roles() {
    let (action, body) = video_task::create(
        "kling-v3-omni",
        &request(VideoTaskInput::FirstLastFrame {
            first_frame: picture("first"),
            last_frame: picture("last"),
        }),
    )
    .expect("omni-video takes both frames");
    assert_eq!(action, "omni-video");
    assert_eq!(
        body["image_list"][0]["image_url"],
        "https://storage.test/first.png"
    );
    assert_eq!(body["image_list"][0]["type"], "first_frame");
    assert_eq!(
        body["image_list"][1]["image_url"],
        "https://storage.test/last.png"
    );
    assert_eq!(body["image_list"][1]["type"], "end_frame");
}

#[test]
fn omni_references_keep_their_order_and_ask_for_the_frame() {
    let (action, body) = video_task::create(
        "kling-video-o1",
        &request(VideoTaskInput::ReferenceImages {
            images: vec![picture("one"), picture("two"), picture("three")],
        }),
    )
    .expect("omni-video takes a reference list");
    assert_eq!(action, "omni-video");
    let urls = body["image_list"]
        .as_array()
        .expect("image_list is an array")
        .iter()
        .map(|entry| entry["image_url"].as_str().expect("image_url").to_string())
        .collect::<Vec<_>>();
    assert_eq!(
        urls,
        [
            "https://storage.test/one.png",
            "https://storage.test/two.png",
            "https://storage.test/three.png"
        ]
    );
    // A reference is not a frame, so no entry may claim one.
    for entry in body["image_list"].as_array().expect("image_list") {
        assert!(entry.get("type").is_none(), "{entry}");
    }
    assert_eq!(body["aspect_ratio"], "16:9");
}

#[test]
fn inline_pictures_are_sent_as_raw_base64() {
    let request = VideoGenerationInput {
        prompt: "a cat walking".to_string(),
        aspect_ratio: VideoAspectRatio::Vertical,
        duration_seconds: 10,
        task: VideoTaskInput::ImageToVideo {
            first_frame: MediaReference::DataUri {
                uri: "data:image/png;base64,QUJD".to_string(),
            },
        },
    };
    let (_, body) =
        video_task::create("kling-v2-6", &request).expect("image2video takes inline pixels");
    assert_eq!(body["image"], "QUJD");
    assert_eq!(body["duration"], "10");
}

fn request(task: VideoTaskInput<MediaReference>) -> VideoGenerationInput {
    VideoGenerationInput {
        prompt: "a cat walking".to_string(),
        aspect_ratio: VideoAspectRatio::Widescreen,
        duration_seconds: 5,
        task,
    }
}

fn picture(name: &str) -> MediaReference {
    MediaReference::PublicUrl {
        url: format!("https://storage.test/{name}.png"),
    }
}
