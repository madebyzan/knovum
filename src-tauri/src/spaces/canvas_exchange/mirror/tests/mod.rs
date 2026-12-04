use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

use super::{build, folder, notes::MirrorNote};
use crate::spaces::queries::package_snapshot::SpaceKnowledgeSnapshot;

struct Fixture {
    root: PathBuf,
    mirror: PathBuf,
    asset: PathBuf,
}

impl Fixture {
    fn new() -> Self {
        let root = std::env::temp_dir().join(format!("space-mirror-test-{}", uuid::Uuid::new_v4()));
        let mirror = root.join("mirror");
        std::fs::create_dir_all(&mirror).unwrap();
        let asset = root.join("image.png");
        std::fs::write(&asset, b"image bytes").unwrap();
        Self {
            root,
            mirror,
            asset,
        }
    }

    fn publish(&self, space_id: &str, note_ids: &[&str]) -> Result<(), String> {
        let mut nodes = vec![serde_json::json!({
            "id": "picture", "type": "file", "x": 0, "y": 0, "width": 100, "height": 100,
            "file": "assets/picture-image.png"
        })];
        let mut mirrored_notes = Vec::new();
        for (index, id) in note_ids.iter().enumerate() {
            nodes.push(serde_json::json!({
                "id": id, "type": "text", "x": index * 300, "y": 0, "width": 200, "height": 100,
                "text": "Projected text"
            }));
            mirrored_notes.push(MirrorNote {
                id: (*id).into(),
                kind: "note".into(),
                title: format!("Note {id}"),
                tags: vec!["draft".into()],
                text: format!("Body of {id}"),
            });
        }
        let document = serde_json::from_value(serde_json::json!({ "nodes": nodes })).unwrap();
        let knowledge = SpaceKnowledgeSnapshot {
            title: "Research".into(),
            relations: vec![
                serde_json::json!({"id": "r2", "targetId": "b", "sourceId": "a"}),
                serde_json::json!({"id": "r1", "targetId": "a", "sourceId": "b"}),
            ],
            object_types: Vec::new(),
            provenance: Vec::new(),
        };
        let resources = vec![(self.asset.clone(), "assets/picture-image.png".into())];
        let mirror = build(
            space_id.into(),
            document,
            &mirrored_notes,
            resources,
            knowledge,
        )?;
        folder::publish(&self.mirror, &mirror)
    }

    fn files(&self) -> BTreeMap<String, Vec<u8>> {
        let mut files = BTreeMap::new();
        collect_files(&self.mirror, &self.mirror, &mut files);
        files
    }

    fn read(&self, relative_path: &str) -> String {
        std::fs::read_to_string(self.mirror.join(relative_path)).unwrap()
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn collect_files(root: &Path, directory: &Path, files: &mut BTreeMap<String, Vec<u8>>) {
    for entry in std::fs::read_dir(directory).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            collect_files(root, &path, files);
            continue;
        }
        let relative_path = path
            .strip_prefix(root)
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/");
        files.insert(relative_path, std::fs::read(&path).unwrap());
    }
}

#[test]
fn mirroring_twice_writes_identical_bytes() {
    let fixture = Fixture::new();
    fixture.publish("space", &["b", "a"]).unwrap();
    let first = fixture.files();
    fixture.publish("space", &["b", "a"]).unwrap();
    assert_eq!(fixture.files(), first);
    assert_eq!(
        first.keys().map(String::as_str).collect::<Vec<_>>(),
        [
            "assets/picture-image.png",
            "canvas.canvas",
            "knowledge/object-types.json",
            "knowledge/provenance.json",
            "knowledge/relations.json",
            "nodes/a.md",
            "nodes/b.md",
            "space.json",
        ]
    );
}

#[test]
fn notes_carry_front_matter_and_the_canvas_links_them() {
    let fixture = Fixture::new();
    fixture.publish("space", &["a"]).unwrap();
    assert_eq!(
        fixture.read("nodes/a.md"),
        "---\nid: \"a\"\nkind: \"note\"\ntitle: \"Note a\"\ntags: [\"draft\"]\n---\n\nBody of a\n"
    );
    let canvas: serde_json::Value = serde_json::from_str(&fixture.read("canvas.canvas")).unwrap();
    assert_eq!(canvas["nodes"][1]["type"], "file");
    assert_eq!(canvas["nodes"][1]["file"], "nodes/a.md");
    assert_eq!(fixture.read("assets/picture-image.png"), "image bytes");
}

#[test]
fn knowledge_rows_are_sorted_by_id_with_sorted_keys() {
    let fixture = Fixture::new();
    fixture.publish("space", &[]).unwrap();
    let relations = fixture.read("knowledge/relations.json");
    assert!(relations.find("\"r1\"").unwrap() < relations.find("\"r2\"").unwrap());
    assert!(relations.find("\"sourceId\"").unwrap() < relations.find("\"targetId\"").unwrap());
}

#[test]
fn rerunning_removes_deleted_notes_and_keeps_unknown_files() {
    let fixture = Fixture::new();
    fixture.publish("space", &["a", "b"]).unwrap();
    std::fs::create_dir(fixture.mirror.join(".git")).unwrap();
    std::fs::write(fixture.mirror.join(".git/HEAD"), "ref").unwrap();
    std::fs::write(fixture.mirror.join("README.md"), "readme").unwrap();
    std::fs::write(fixture.mirror.join("nodes/handwritten.md"), "mine").unwrap();
    fixture.publish("space", &["a"]).unwrap();
    let files = fixture.files();
    assert!(files.contains_key("nodes/a.md"));
    assert!(!files.contains_key("nodes/b.md"));
    for kept in [".git/HEAD", "README.md", "nodes/handwritten.md"] {
        assert!(files.contains_key(kept), "removed {kept}");
    }
    let manifest: serde_json::Value = serde_json::from_str(&fixture.read("space.json")).unwrap();
    assert!(!manifest["files"]
        .as_array()
        .unwrap()
        .contains(&"nodes/b.md".into()));
}

#[test]
fn refuses_a_non_empty_folder_that_is_not_this_mirror() {
    let fixture = Fixture::new();
    std::fs::write(fixture.mirror.join("README.md"), "readme").unwrap();
    assert!(fixture.publish("space", &["a"]).is_err());
    assert_eq!(fixture.files().keys().collect::<Vec<_>>(), ["README.md"]);

    let other = Fixture::new();
    other.publish("other-space", &["a"]).unwrap();
    let before = other.files();
    assert!(other.publish("space", &["a"]).is_err());
    assert_eq!(other.files(), before);
}

#[test]
fn accepts_a_folder_holding_only_hidden_entries() {
    let fixture = Fixture::new();
    std::fs::create_dir(fixture.mirror.join(".git")).unwrap();
    fixture.publish("space", &["a"]).unwrap();
    assert!(fixture.files().contains_key("nodes/a.md"));
}

#[test]
fn never_removes_paths_outside_the_mirror_layout() {
    let fixture = Fixture::new();
    fixture.publish("space", &["a"]).unwrap();
    std::fs::write(fixture.mirror.join("README.md"), "readme").unwrap();
    let mut manifest: serde_json::Value =
        serde_json::from_str(&fixture.read("space.json")).unwrap();
    manifest["files"]
        .as_array_mut()
        .unwrap()
        .insert(0, "README.md".into());
    std::fs::write(fixture.mirror.join("space.json"), manifest.to_string()).unwrap();
    assert!(fixture.publish("space", &["a"]).is_err());
    assert!(fixture.files().contains_key("README.md"));
}

#[test]
fn rejects_node_ids_that_are_not_file_safe() {
    for id in ["", "../escape", "nested/note", ".hidden", "C:note"] {
        assert!(super::notes::note_path(id).is_err(), "accepted {id}");
    }
}
