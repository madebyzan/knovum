#[test]
fn image_document_loads_payload() {
    let mut payload = serde_json::json!({
        "assetPath":"/managed/image.png", "sourceRevision":"sha256:source", "fileName":"image.png"
    });
    let document = super::document::from_payload(&payload).unwrap();
    assert_eq!(document.source_path, "/managed/image.png");
    assert_eq!(document.source_revision, "sha256:source");
    assert_eq!(document.file_name, "image.png");
    assert_eq!(document.edit, serde_json::Value::Null);

    payload["imageEdit"] = serde_json::json!({"crop": [0, 0, 100, 100]});
    let document = super::document::from_payload(&payload).unwrap();
    assert_eq!(document.edit, serde_json::json!({"crop": [0, 0, 100, 100]}));
}
