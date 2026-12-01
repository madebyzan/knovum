use serde_json::{json, Value};

use super::super::request::task_payload;
use crate::ai::contracts::{
    MediaReference, VideoAspectRatio, VideoGenerationInput, VideoTaskInput,
};

const FIRST_URI: &str = "data:image/png;base64,AAAA";
const LAST_URI: &str = "data:image/png;base64,BBBB";

fn location(label: &str) -> MediaReference {
    MediaReference::DataUri {
        uri: format!("data:image/png;base64,{label}"),
    }
}

fn payload_for(task: VideoTaskInput<MediaReference>) -> Value {
    task_payload(
        "doubao-seedance-2-5-260628",
        &VideoGenerationInput {
            prompt: "a paper boat crossing a kitchen sink".to_string(),
            aspect_ratio: VideoAspectRatio::Widescreen,
            duration_seconds: 12,
            task,
        },
    )
}

fn content(payload: &Value) -> Vec<Value> {
    payload["content"].as_array().expect("content").clone()
}

fn role_for(content: &[Value], url: &str) -> Option<String> {
    content
        .iter()
        .find(|entry| entry["image_url"]["url"] == json!(url))
        .map(|entry| entry["role"].as_str().expect("role").to_string())
}

#[test]
fn a_prompt_alone_is_the_whole_content_list() {
    let payload = payload_for(VideoTaskInput::TextToVideo);
    assert_eq!(
        content(&payload),
        vec![json!({
            "type": "text",
            "text": "a paper boat crossing a kitchen sink",
        })]
    );
    assert_eq!(payload["duration"], 12);
    assert_eq!(payload["ratio"], "16:9");
}

#[test]
fn a_first_frame_is_labelled_and_decides_the_shape() {
    let payload = payload_for(VideoTaskInput::ImageToVideo {
        first_frame: location("AAAA"),
    });
    let entries = content(&payload);
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[1]["type"], "image_url");
    assert_eq!(
        role_for(&entries, FIRST_URI).as_deref(),
        Some("first_frame")
    );
    // A pinned picture already is the frame, and the Seedance 2.5 series takes
    // no ratio beside one.
    assert!(payload.get("ratio").is_none());
}

#[test]
fn a_last_frame_is_labelled_apart_from_the_first() {
    let entries = content(&payload_for(VideoTaskInput::FirstLastFrame {
        first_frame: location("AAAA"),
        last_frame: location("BBBB"),
    }));
    assert_eq!(
        role_for(&entries, FIRST_URI).as_deref(),
        Some("first_frame")
    );
    assert_eq!(role_for(&entries, LAST_URI).as_deref(), Some("last_frame"));
}

#[test]
fn a_reference_set_is_sent_whole_as_reference_images() {
    let payload = payload_for(VideoTaskInput::ReferenceImages {
        images: vec![location("AAAA"), location("BBBB"), location("CCCC")],
    });
    let entries = content(&payload);
    assert_eq!(entries.len(), 4);
    let roles: Vec<&str> = entries[1..]
        .iter()
        .map(|entry| entry["role"].as_str().expect("role"))
        .collect();
    assert_eq!(roles, ["reference_image"; 3]);
    assert_eq!(entries[3]["image_url"]["url"], "data:image/png;base64,CCCC");
    // References steer a clip without pinning its ends, so the frame asked for
    // still travels.
    assert_eq!(payload["ratio"], "16:9");
}
