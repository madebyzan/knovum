use super::validate_payload_shape;
use serde_json::json;

#[test]
fn directory_and_archive_node_kinds_are_not_space_contracts() {
    for kind in ["folder", "archive"] {
        let data = json!({"kind": kind, "title": "Project", "fileName": "Project", "assetPath": "/assets/project"});
        assert_eq!(
            validate_payload_shape(kind, &data).unwrap_err(),
            "Unsupported Space node kind"
        );
    }
}

fn video() -> serde_json::Value {
    json!({
        "kind": "video", "title": "Video", "assetPath": "/video.mp4", "fileName": "video.mp4",
        "sourceRevision": "revision"
    })
}

#[test]
fn editor_payload_fields_reach_the_node_save_boundary() {
    validate_payload_shape("video", &video()).unwrap();
    let markdown = json!({
        "kind": "markdown", "title": "Document", "text": "Draft",
        "tiptapContent": {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Draft"}]}]}
    });
    validate_payload_shape("markdown", &markdown).unwrap();
    let website = json!({
        "kind": "website", "title": "Website Title", "url": "https://example.com",
        "pageTitle": "Original Page Title", "faviconPath": "favicon.png"
    });
    validate_payload_shape("website", &website).unwrap();
}

#[test]
fn retired_video_edit_project_field_is_rejected() {
    let mut data = video();
    data["videoEditProject"] = json!({"version": 1});
    assert!(validate_payload_shape("video", &data).is_err());
}

#[test]
fn a_video_cover_carries_its_recognition_record_like_an_image() {
    let mut data = video();
    data["textRecognition"] =
        serde_json::json!({"sourceRevision":"cover","modelSpecId":"ocr","generatedAt":1});
    validate_payload_shape("video", &data).unwrap();
    data["textRecognition"]["text"] = "read".into();
    assert!(
        validate_payload_shape("video", &data).is_err(),
        "the text lives in passages"
    );
}

#[test]
fn markdown_rich_text_uses_the_document_boundary_validation() {
    let mut data = json!({"kind": "markdown", "title": "Document", "text": "Draft", "tiptapContent": {"type": "paragraph"}});
    assert!(validate_payload_shape("markdown", &data).is_err());
    data["tiptapContent"] = json!({"type": "doc", "unexpected": true});
    assert!(validate_payload_shape("markdown", &data).is_err());
    data["tiptapContent"] = json!({"type": "doc", "content": "invalid"});
    assert!(validate_payload_shape("markdown", &data).is_err());
}
