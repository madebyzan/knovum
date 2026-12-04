mod folder;
mod notes;

use std::{collections::BTreeMap, path::PathBuf};

use serde::Deserialize;
use serde_json::Value;
use tauri::AppHandle;

use super::contracts::JsonCanvasDocumentV1;
use super::export::ExportResource;
use crate::spaces::queries::package_snapshot::SpaceKnowledgeSnapshot;

const MIRROR_FORMAT: &str = "knovum-space-mirror";
const MIRROR_VERSION: u64 = 1;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct MirrorRequest {
    directory_path: String,
    space_id: String,
    document: JsonCanvasDocumentV1,
    resources: Vec<ExportResource>,
    notes: Vec<notes::MirrorNote>,
}

impl MirrorRequest {
    pub(super) fn space_id(&self) -> &str {
        &self.space_id
    }
}

enum MirrorFile {
    Bytes(Vec<u8>),
    Copy(PathBuf),
}

struct Mirror {
    space_id: String,
    title: String,
    files: BTreeMap<String, MirrorFile>,
}

pub(super) fn write(
    app: &AppHandle,
    request: MirrorRequest,
    knowledge: SpaceKnowledgeSnapshot,
) -> Result<(), String> {
    let directory = PathBuf::from(&request.directory_path);
    crate::spaces::assets::authorize_destination(app, &directory)?;
    super::validation::validate(&request.document)?;
    let resources = super::export::plan_resources(app, &request.document, &request.resources)?;
    let mirror = build(
        request.space_id,
        request.document,
        &request.notes,
        resources,
        knowledge,
    )?;
    folder::publish(&directory, &mirror)
}

fn build(
    space_id: String,
    mut document: JsonCanvasDocumentV1,
    notes: &[notes::MirrorNote],
    resources: Vec<(PathBuf, String)>,
    knowledge: SpaceKnowledgeSnapshot,
) -> Result<Mirror, String> {
    let mut files = BTreeMap::new();
    for note in notes {
        let note_file = MirrorFile::Bytes(notes::render(note)?);
        if files
            .insert(notes::note_path(&note.id)?, note_file)
            .is_some()
        {
            return Err("Mirrored notes must be unique".into());
        }
    }
    notes::link_notes(&mut document, notes)?;
    files.insert(
        "canvas.canvas".into(),
        MirrorFile::Bytes(json_bytes(&document)?),
    );
    for (source, relative_path) in resources {
        files.insert(relative_path, MirrorFile::Copy(source));
    }
    insert_knowledge(&mut files, knowledge.relations, "relations")?;
    insert_knowledge(&mut files, knowledge.object_types, "object-types")?;
    insert_knowledge(&mut files, knowledge.provenance, "provenance")?;
    Ok(Mirror {
        space_id,
        title: knowledge.title,
        files,
    })
}

fn insert_knowledge(
    files: &mut BTreeMap<String, MirrorFile>,
    mut rows: Vec<Value>,
    name: &str,
) -> Result<(), String> {
    rows.sort_by(|left, right| left["id"].as_str().cmp(&right["id"].as_str()));
    let bytes = json_bytes(&rows)?;
    files.insert(format!("knowledge/{name}.json"), MirrorFile::Bytes(bytes));
    Ok(())
}

fn json_bytes(value: &impl serde::Serialize) -> Result<Vec<u8>, String> {
    let mut value = serde_json::to_value(value).map_err(|error| error.to_string())?;
    value.sort_all_objects();
    let mut bytes = serde_json::to_vec_pretty(&value).map_err(|error| error.to_string())?;
    bytes.push(b'\n');
    Ok(bytes)
}

#[cfg(test)]
mod tests;
