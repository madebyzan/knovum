use super::*;
use serde_json::json;

#[test]
fn every_durable_action_has_an_execution_handler() {
    use crate::spaces::actions::SpaceActionExecutionMode;

    for action in crate::spaces::actions::definitions() {
        let has_handler = handler(action.id).is_some();
        assert_eq!(
            has_handler,
            matches!(action.execution_mode, SpaceActionExecutionMode::Durable),
            "Action {} has an inconsistent execution mode and handler",
            action.id,
        );
    }
}
fn prepared() -> Value {
    json!({"outputNodeId":"output", "inputs":[{"nodeId":"note","role":"primary","sourceRevision":"knowledge:1","revisionBasis":"knowledge"}], "target":{"type":"agent","runtimeKind":"codex"}})
}
#[test]
fn text_action_parameters_project_to_strict_engine_requests() {
    let value = request_value(
        "generate-document",
        "run",
        "space",
        &json!({"title":"Doc","purpose":"Explain","outputFormat":"pdf"}),
        &prepared(),
    )
    .unwrap();
    decode::<grounded_document::GenerateGroundedDocumentRequest>(value).unwrap();

    let render = request_value(
        "render-document",
        "run",
        "space",
        &json!({"title":"Doc","format":"docx","markdown":"# Hello"}),
        &json!({"outputNodeId":"output","inputs":[]}),
    )
    .unwrap();
    decode::<document_rendering::RenderDocumentRequest>(render).unwrap();
}
#[test]
fn image_and_video_actions_project_to_strict_engine_requests() {
    let value = image_request(
        request_value(
            "generate-image",
            "run",
            "space",
            &json!({"title":"Image", "prompt":"Explain", "aspectRatio":"1:1"}),
            &prepared(),
        )
        .unwrap(),
    )
    .unwrap();
    decode::<visualization::GenerateVisualizationRequest>(value).unwrap();
    let value = request_value(
        "generate-video",
        "run",
        "space",
        &json!({"title":"Video","prompt":"Explain","aspectRatio":"16:9","durationSeconds":5,"inputMode":"text-to-video"}),
        &prepared(),
    )
    .unwrap();
    decode::<video_generation::GenerateVideoRequest>(value).unwrap();

    let media = request_value(
        "import-media",
        "run",
        "space",
        &json!({"url":"https://www.youtube.com/watch?v=KFhJf78JTEU","kind":"video","title":"Helix 02","tags":["figure-ai"],"sectionId":"sec-1"}),
        &json!({"outputNodeId":"output","inputs":[]}),
    )
    .unwrap();
    let decoded_media = decode::<media_import::ImportMediaRequest>(media).unwrap();
    assert!(media_import::validate_request(&decoded_media).is_ok());

    let bad_media = request_value(
        "import-media",
        "run",
        "space",
        &json!({"url":"file:///etc/passwd"}),
        &json!({"outputNodeId":"output","inputs":[]}),
    )
    .unwrap();
    let decoded_bad = decode::<media_import::ImportMediaRequest>(bad_media).unwrap();
    assert!(media_import::validate_request(&decoded_bad).is_err());
}
