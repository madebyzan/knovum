use super::{prepare_read_only_sources, verify_sources_unchanged};

#[test]
fn prepare_read_only_sources_stages_copies_into_workspace_ro() {
    let root = std::env::temp_dir().join(format!("knovum-ro-stage-{}", uuid::Uuid::new_v4()));
    let vault = root.join("vault");
    let workspace = root.join("workspace");
    std::fs::create_dir_all(&vault).unwrap();
    std::fs::create_dir_all(&workspace).unwrap();
    let source = vault.join("chart.png");
    std::fs::write(&source, b"png-bytes").unwrap();

    let (staged, revisions) =
        prepare_read_only_sources(&workspace, vec![source.clone()]).expect("stage succeeds");
    assert_eq!(staged.len(), 1);
    assert_eq!(revisions.len(), 1);
    let expected_ro = dunce::canonicalize(workspace.join("ro")).unwrap();
    assert!(staged[0].starts_with(&expected_ro));
    assert_ne!(staged[0], dunce::canonicalize(&source).unwrap());
    assert_eq!(std::fs::read(&staged[0]).unwrap(), b"png-bytes");
    verify_sources_unchanged(&staged, revisions).expect("staged revision matches");

    let _ = std::fs::remove_dir_all(&root);
}
