use serde_json::json;

use super::{resolve, RevisionBasis};

#[test]
fn rendered_revision_tracks_image_edits_but_not_annotations() {
    let mut image = json!({"sourceRevision": "sha256:asset", "title": "First", "imageEdit": null});
    let original = resolve("image", &image, RevisionBasis::Rendered).unwrap();
    image["title"] = json!("Renamed");
    image["imageComments"] = json!([{"body": "Comment"}]);
    assert_eq!(
        resolve("image", &image, RevisionBasis::Rendered).unwrap(),
        original
    );

    image["imageEdit"] = crate::test_fixtures::quarter_turn_image_edit();
    assert_ne!(
        resolve("image", &image, RevisionBasis::Rendered).unwrap().0,
        original.0
    );
    assert_eq!(
        resolve("image", &image, RevisionBasis::Asset).unwrap().0,
        "sha256:asset"
    );
}
