use super::normalize_legacy_node_fields;
use serde_json::json;

#[test]
fn normalizes_legacy_fields_only_for_matching_kinds_and_numeric_sizes() {
    let mut custom_object = json!({
        "kind": "object",
        "entries": [{ "width": 100 }],
        "videoEditProject": {
            "textTrack": { "overlays": [{ "style": { "size": "large" } }] }
        }
    });
    normalize_legacy_node_fields(&mut custom_object);
    assert!(custom_object.get("entries").is_some());
    assert!(custom_object["entries"][0].get("width").is_some());
    assert_eq!(
        custom_object["videoEditProject"]["textTrack"]["overlays"][0]["style"]["size"],
        "large"
    );

    let mut legacy_video = json!({
        "kind": "video",
        "videoEditProject": {
            "textTrack": { "overlays": [{ "style": { "size": 24 } }] }
        }
    });
    normalize_legacy_node_fields(&mut legacy_video);
    assert_eq!(
        legacy_video["videoEditProject"]["textTrack"]["overlays"][0]["style"]["fontSizePx"],
        24
    );
    assert!(
        legacy_video["videoEditProject"]["textTrack"]["overlays"][0]["style"]
            .get("size")
            .is_none()
    );
}
