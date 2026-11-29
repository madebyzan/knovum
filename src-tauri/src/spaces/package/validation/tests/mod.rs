use super::validate_manifest_version;

#[test]
fn accepts_only_current_space_packages() {
    let version = crate::spaces::package::PACKAGE_VERSION;
    assert_eq!(version, 1);
    assert!(validate_manifest_version(&format!(
        r#"{{"format":"knovum-space","version":{version}}}"#
    ))
    .is_ok());
    for obsolete in [0, 2, 7] {
        assert!(validate_manifest_version(&format!(
            r#"{{"format":"knovum-space","version":{obsolete}}}"#
        ))
        .is_err());
    }
    assert!(
        validate_manifest_version(&format!(r#"{{"format":"other","version":{version}}}"#)).is_err()
    );
}

#[test]
fn upgrades_v1_video_provenance_without_inventing_frame_roles() {
    let source = serde_json::json!({
        "format": "knovum-space",
        "version": 1,
        "derivations": [
            {
                "inputs": [],
                "generatedVideo": {
                    "prompt": "text scene", "aspectRatio": "16:9", "durationSeconds": 5,
                    "executionSource": {"type":"agent","runtimeKind":"codex"}, "operationId": null
                }
            },
            {
                "inputs": [{"sourceSnapshot": {"kind":"image","title":"Frame"}}],
                "generatedVideo": {
                    "prompt": "image scene", "aspectRatio": "16:9", "durationSeconds": 5,
                    "executionSource": {"type":"agent","runtimeKind":"codex"}, "operationId": null
                }
            },
            {
                "inputs": [
                    {"sourceSnapshot": {"kind":"image","title":"Reference A"}},
                    {"sourceSnapshot": {"kind":"image","title":"Reference B"}}
                ],
                "generatedVideo": {
                    "prompt": "reference scene", "aspectRatio": "16:9", "durationSeconds": 5,
                    "executionSource": {"type":"agent","runtimeKind":"codex"}, "operationId": null
                }
            }
        ]
    });
    let upgraded = super::upgrade_manifest(&source.to_string()).expect("v1 upgrade");
    let value: serde_json::Value = serde_json::from_str(&upgraded).expect("upgraded JSON");
    assert_eq!(value["version"], 2);
    assert_eq!(value["derivations"][0]["generatedVideo"]["inputMode"], "text-to-video");
    assert_eq!(value["derivations"][1]["generatedVideo"]["inputMode"], "image-to-video");
    assert_eq!(value["derivations"][2]["generatedVideo"]["inputMode"], "reference-images");
    assert!(super::validate_manifest_version(&upgraded).is_ok());
}

#[test]
fn accepts_only_the_current_package_version_after_upgrade() {
    assert_eq!(crate::spaces::package::PACKAGE_VERSION, 2);
    let current = r#"{"format":"knovum-space","version":2,"derivations":[]}"#;
    assert!(super::validate_manifest_version(current).is_ok());
    for version in [0, 1, 3, 7] {
        let value = format!(r#"{{"format":"knovum-space","version":{version},"derivations":[]}}"#);
        assert!(super::validate_manifest_version(&value).is_err());
    }
    assert!(super::upgrade_manifest(r#"{"format":"other","version":1,"derivations":[]}"#).is_err());
}
