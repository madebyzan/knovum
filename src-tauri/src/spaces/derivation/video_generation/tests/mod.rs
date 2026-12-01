use serde_json::{json, Map, Value};

use super::preparation::task_from_selection;
use super::prompt::assemble;
use super::GenerateVideoRequest;
use crate::ai::contracts::{VideoAspectRatio, VideoInputMode, VideoTaskInput};

#[test]
fn prompt_keeps_source_knowledge_and_direction_separate() {
    let prompt = assemble("Scene one: verified fact.", "Slow camera movement").expect("prompt");
    assert!(prompt.contains("SOURCE KNOWLEDGE\nScene one: verified fact."));
    assert!(prompt.contains("CREATIVE DIRECTION\nSlow camera movement"));
}

#[test]
fn with_no_source_the_direction_is_the_whole_prompt() {
    assert_eq!(
        assemble("  ", " Slow dolly over a harbour ").unwrap(),
        "Slow dolly over a harbour"
    );
    assert!(assemble("Scene one.", "  ").is_err());
}

#[test]
fn a_prompt_only_task_carries_no_frames() {
    let task = task_from_selection(VideoInputMode::TextToVideo, Vec::<&str>::new()).unwrap();
    assert_eq!(task.mode(), VideoInputMode::TextToVideo);
    assert!(task.media().is_empty());
}

#[test]
fn a_first_frame_task_carries_the_first_selected_image() {
    let task = task_from_selection(VideoInputMode::ImageToVideo, vec!["first", "second"]).unwrap();
    let VideoTaskInput::ImageToVideo { first_frame } = task else {
        panic!("a first frame task keeps its own frame");
    };
    assert_eq!(first_frame, "first");
}

#[test]
fn a_keyframed_task_puts_the_two_selections_at_the_two_ends() {
    let task = task_from_selection(VideoInputMode::FirstLastFrame, vec!["first", "last"]).unwrap();
    let VideoTaskInput::FirstLastFrame {
        first_frame,
        last_frame,
    } = task
    else {
        panic!("a keyframed task keeps both of its own ends");
    };
    assert_eq!(first_frame, "first");
    assert_eq!(last_frame, "last");
}

#[test]
fn a_reference_task_carries_the_whole_selection_in_order() {
    let task =
        task_from_selection(VideoInputMode::ReferenceImages, vec!["one", "two", "three"]).unwrap();
    let VideoTaskInput::ReferenceImages { images } = &task else {
        panic!("a reference task keeps its own set");
    };
    assert_eq!(images, &["one", "two", "three"]);
    assert_eq!(task.media(), vec![&"one", &"two", &"three"]);
}

#[test]
fn a_selection_without_the_frames_a_mode_names_is_refused() {
    let error = task_from_selection(VideoInputMode::FirstLastFrame, vec!["first"]).unwrap_err();
    assert!(error.contains("takes 2 images"), "{error}");
    assert!(error.contains("the selection carries 1"), "{error}");
    assert!(task_from_selection(VideoInputMode::ImageToVideo, Vec::<&str>::new()).is_err());
    assert!(task_from_selection(VideoInputMode::ReferenceImages, Vec::<&str>::new()).is_err());
}

#[test]
fn the_action_names_the_input_mode_it_asks_for() {
    let request: GenerateVideoRequest = serde_json::from_value(engine_request(json!({
        "inputMode": "first-last-frame",
        "aspectRatio": "16:9",
        "durationSeconds": 10,
    })))
    .expect("the Action parameters project onto the engine request");
    assert_eq!(request.input_mode, VideoInputMode::FirstLastFrame);
    assert_eq!(request.aspect_ratio, VideoAspectRatio::Widescreen);
    assert_eq!(request.duration_seconds, 10);
}

#[test]
fn a_request_that_does_not_name_an_input_mode_is_refused() {
    let request = serde_json::from_value::<GenerateVideoRequest>(engine_request(json!({
        "aspectRatio": "16:9",
        "durationSeconds": 10,
    })));
    assert!(request.is_err());
}

/// One engine request: the parameters under test plus the identity the Action
/// projection adds around them.
fn engine_request(parameters: Value) -> Value {
    let mut request = Map::from_iter([
        ("id".to_owned(), json!("run")),
        ("spaceId".to_owned(), json!("space")),
        ("outputNodeId".to_owned(), json!("output")),
        ("inputs".to_owned(), json!([])),
        ("prompt".to_owned(), json!("Slow dolly over a harbour")),
        (
            "target".to_owned(),
            json!({"type": "agent", "runtimeKind": "codex"}),
        ),
    ]);
    let parameters = parameters
        .as_object()
        .expect("Action parameters are an object")
        .clone();
    request.extend(parameters);
    Value::Object(request)
}
