use super::*;
fn workspace() -> super::super::TaskWorkspace {
    let root = std::env::temp_dir().join(format!("knovum-task-result-{}", uuid::Uuid::new_v4()));
    artifacts::prepare(&root).unwrap();
    super::super::TaskWorkspace(root)
}
#[test]
fn only_the_valid_named_file_is_a_deliverable_and_workspaces_are_cleaned() {
    let workspace = workspace();
    assert!(read(&workspace.0, "result.txt", 1024).is_err());
    fs::write(
        workspace.0.join("unrelated.txt"),
        "ordinary chat is not a result",
    )
    .unwrap();
    assert!(read(&workspace.0, "result.txt", 1024).is_err());
    fs::write(workspace.0.join("result.txt"), "strict output").unwrap();
    assert_eq!(
        read(&workspace.0, "result.txt", 1024).unwrap(),
        b"strict output"
    );
    let path = workspace.0.clone();
    drop(workspace);
    assert!(!path.exists());
}
#[test]
fn empty_oversized_and_escaping_artifacts_are_rejected() {
    let workspace = workspace();
    fs::write(workspace.0.join("artifact.txt"), b"").unwrap();
    assert!(read(&workspace.0, "artifact.txt", 1024).is_err());
    fs::write(workspace.0.join("artifact.txt"), [1u8; 33]).unwrap();
    assert!(read(&workspace.0, "artifact.txt", 32).is_err());
    assert!(read(&workspace.0, "../artifact.txt", 1024).is_err());
}
#[cfg(unix)]
#[test]
fn a_symlink_is_not_an_authorized_artifact_file() {
    let workspace = workspace();
    fs::write(workspace.0.join("actual.txt"), "output").unwrap();
    std::os::unix::fs::symlink(
        workspace.0.join("actual.txt"),
        workspace.0.join("artifact.txt"),
    )
    .unwrap();
    assert!(read(&workspace.0, "artifact.txt", 1024).is_err());
}

#[test]
fn read_media_accepts_preferred_or_alternate_format_workspace_deliverables() {
    let workspace = workspace();
    fs::write(workspace.0.join("notes.txt"), b"not an image").unwrap();
    assert!(read_media(&workspace.0, "image.png", &["png", "jpg", "webp"], 1024).is_err());

    fs::write(
        workspace.0.join("message-abc-generated-cover.webp"),
        b"webp-bytes",
    )
    .unwrap();
    assert_eq!(
        read_media(&workspace.0, "image.png", &["png", "jpg", "webp"], 1024).unwrap(),
        b"webp-bytes"
    );

    fs::write(workspace.0.join("image.png"), b"preferred-png").unwrap();
    assert_eq!(
        read_media(&workspace.0, "image.png", &["png", "jpg", "webp"], 1024).unwrap(),
        b"preferred-png"
    );
}

#[cfg(unix)]
#[test]
fn read_media_ignores_symlinks_and_oversized_files() {
    let workspace = workspace();
    let outside = std::env::temp_dir().join(format!("knovum-outside-{}.png", uuid::Uuid::new_v4()));
    fs::write(&outside, b"secret").unwrap();
    std::os::unix::fs::symlink(&outside, workspace.0.join("escaped.png")).unwrap();
    fs::write(workspace.0.join("huge.png"), [1u8; 64]).unwrap();
    assert!(read_media(&workspace.0, "image.png", &["png"], 32).is_err());
    let _ = fs::remove_file(&outside);
}
