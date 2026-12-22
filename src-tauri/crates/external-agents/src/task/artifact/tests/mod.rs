use super::*;

fn workspace() -> super::super::TaskWorkspace {
    let root = std::env::temp_dir().join(format!("knovum-task-result-{}", uuid::Uuid::new_v4()));
    artifacts::prepare(&root).unwrap();
    super::super::TaskWorkspace(root)
}

#[test]
fn only_the_explicitly_named_staged_file_is_a_deliverable() {
    let workspace = workspace();
    let stage = workspace.0.join("stage");
    assert!(read(&stage, "result.txt", 1024).is_err());
    fs::write(stage.join("unrelated.png"), "must not be blind-scanned").unwrap();
    assert!(read_staged(&stage, "image.png", Some(&["png", "webp"]), 1024).is_err());

    fs::write(stage.join("image.png"), "strict output").unwrap();
    assert_eq!(
        read_staged(&stage, "image.png", Some(&["png", "webp"]), 1024).unwrap(),
        b"strict output"
    );

    let path = workspace.0.clone();
    drop(workspace);
    assert!(!path.exists());
}

#[test]
fn empty_oversized_wrong_extension_and_escaping_artifacts_are_rejected() {
    let workspace = workspace();
    let stage = workspace.0.join("stage");
    fs::write(stage.join("artifact.txt"), b"").unwrap();
    assert!(read(&stage, "artifact.txt", 1024).is_err());
    fs::write(stage.join("artifact.txt"), [1u8; 33]).unwrap();
    assert!(read(&stage, "artifact.txt", 32).is_err());
    assert!(read(&stage, "../artifact.txt", 1024).is_err());
    assert!(read_staged(&stage, "artifact.txt", Some(&["png"]), 1024).is_err());
}

#[cfg(unix)]
#[test]
fn a_symlink_is_not_an_authorized_artifact_file() {
    let workspace = workspace();
    let stage = workspace.0.join("stage");
    fs::write(stage.join("actual.png"), "output").unwrap();
    std::os::unix::fs::symlink(stage.join("actual.png"), stage.join("image.png")).unwrap();
    assert!(read_staged(&stage, "image.png", Some(&["png"]), 1024).is_err());
}
