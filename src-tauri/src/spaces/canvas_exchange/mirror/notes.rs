use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::super::contracts::{FileNodeV1, JsonCanvasDocumentV1, JsonCanvasNodeV1};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct MirrorNote {
    pub(super) id: String,
    pub(super) kind: String,
    pub(super) title: String,
    pub(super) tags: Vec<String>,
    pub(super) text: String,
}

pub(super) fn note_path(id: &str) -> Result<String, String> {
    let file_safe = !id.is_empty()
        && id
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'));
    if !file_safe {
        return Err("A mirrored note needs a file-safe node id".into());
    }
    Ok(format!("nodes/{id}.md"))
}

pub(super) fn render(note: &MirrorNote) -> Result<Vec<u8>, String> {
    // JSON scalars are valid YAML, so every value is quoted and escaped the same way.
    let mut markdown = String::from("---\n");
    markdown.push_str(&format!("id: {}\n", front_matter_value(&note.id)?));
    markdown.push_str(&format!("kind: {}\n", front_matter_value(&note.kind)?));
    markdown.push_str(&format!("title: {}\n", front_matter_value(&note.title)?));
    markdown.push_str(&format!("tags: {}\n", front_matter_value(&note.tags)?));
    markdown.push_str("---\n\n");
    markdown.push_str(&note.text);
    if !markdown.ends_with('\n') {
        markdown.push('\n');
    }
    Ok(markdown.into_bytes())
}

fn front_matter_value(value: &impl Serialize) -> Result<String, String> {
    serde_json::to_string(value).map_err(|error| error.to_string())
}

pub(super) fn link_notes(
    document: &mut JsonCanvasDocumentV1,
    notes: &[MirrorNote],
) -> Result<(), String> {
    let mut unlinked: HashSet<&str> = notes.iter().map(|note| note.id.as_str()).collect();
    let mut nodes = Vec::with_capacity(document.nodes.len());
    for node in std::mem::take(&mut document.nodes) {
        let JsonCanvasNodeV1::Text(text) = node else {
            nodes.push(node);
            continue;
        };
        if !unlinked.remove(text.frame.id.as_str()) {
            nodes.push(JsonCanvasNodeV1::Text(text));
            continue;
        }
        nodes.push(JsonCanvasNodeV1::File(FileNodeV1 {
            file: note_path(&text.frame.id)?,
            frame: text.frame,
            subpath: None,
            extensions: text.extensions,
        }));
    }
    if !unlinked.is_empty() {
        return Err("Every mirrored note needs its text node on the canvas".into());
    }
    document.nodes = nodes;
    Ok(())
}
