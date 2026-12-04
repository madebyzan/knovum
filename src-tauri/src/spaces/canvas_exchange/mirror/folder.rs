use std::{
    collections::BTreeSet,
    fs,
    io::ErrorKind,
    path::{Component, Path},
};

use serde::{Deserialize, Serialize};

use super::{json_bytes, Mirror, MirrorFile, MIRROR_FORMAT, MIRROR_VERSION};
use crate::foundation::scratch_file::ScratchFile;

const MANIFEST: &str = "space.json";
const MIRROR_FOLDERS: [&str; 3] = ["nodes", "assets", "knowledge"];

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SpaceManifest {
    format: String,
    version: u64,
    id: String,
    title: String,
    files: BTreeSet<String>,
}

pub(super) fn publish(directory: &Path, mirror: &Mirror) -> Result<(), String> {
    let previous = claim(directory, &mirror.space_id)?;
    let current: BTreeSet<String> = mirror.files.keys().cloned().collect();
    // Owning both generations until the end lets a rerun remove what an interrupted run wrote.
    write_manifest(
        directory,
        mirror,
        previous.union(&current).cloned().collect(),
    )?;
    for (relative_path, file) in &mirror.files {
        write_file(directory, relative_path, file)?;
    }
    for relative_path in previous.difference(&current) {
        remove_file(directory, relative_path)?;
    }
    write_manifest(directory, mirror, current)
}

fn claim(directory: &Path, space_id: &str) -> Result<BTreeSet<String>, String> {
    if !directory.is_dir() {
        return Err("A Space mirror needs a folder".into());
    }
    let bytes = match fs::read(directory.join(MANIFEST)) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            if has_visible_entries(directory)? {
                return Err(foreign_folder());
            }
            return Ok(BTreeSet::new());
        }
        Err(error) => return Err(error.to_string()),
    };
    let manifest: SpaceManifest = serde_json::from_slice(&bytes).map_err(|_| foreign_folder())?;
    if manifest.format != MIRROR_FORMAT || manifest.id != space_id {
        return Err(foreign_folder());
    }
    if manifest.version != MIRROR_VERSION {
        return Err("This Space mirror was written by an unsupported version".into());
    }
    if !manifest.files.iter().all(|path| is_mirror_path(path)) {
        return Err("The Space mirror lists a file outside its own layout".into());
    }
    Ok(manifest.files)
}

fn foreign_folder() -> String {
    "The folder is not empty and is not a mirror of this Space".into()
}

// Hidden entries such as .git or .DS_Store do not make a fresh repository foreign.
fn has_visible_entries(directory: &Path) -> Result<bool, String> {
    for entry in fs::read_dir(directory).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if !entry.file_name().to_string_lossy().starts_with('.') {
            return Ok(true);
        }
    }
    Ok(false)
}

fn is_mirror_path(relative_path: &str) -> bool {
    if relative_path == "canvas.canvas" {
        return true;
    }
    let Some((folder, name)) = relative_path.split_once('/') else {
        return false;
    };
    let mut components = Path::new(name).components();
    MIRROR_FOLDERS.contains(&folder)
        && !name.contains('\\')
        && matches!(components.next(), Some(Component::Normal(_)))
        && components.next().is_none()
}

fn write_manifest(
    directory: &Path,
    mirror: &Mirror,
    files: BTreeSet<String>,
) -> Result<(), String> {
    let manifest = SpaceManifest {
        format: MIRROR_FORMAT.into(),
        version: MIRROR_VERSION,
        id: mirror.space_id.clone(),
        title: mirror.title.clone(),
        files,
    };
    write_file(
        directory,
        MANIFEST,
        &MirrorFile::Bytes(json_bytes(&manifest)?),
    )
}

fn write_file(directory: &Path, relative_path: &str, file: &MirrorFile) -> Result<(), String> {
    let target = directory.join(relative_path);
    let folder = target.parent().ok_or("Mirror file has no folder")?;
    if folder != directory {
        prepare_folder(folder)?;
    }
    let scratch = ScratchFile::new(folder.join(format!(".mirror-{}", uuid::Uuid::new_v4())));
    match file {
        MirrorFile::Bytes(bytes) => fs::write(scratch.path(), bytes),
        MirrorFile::Copy(source) => fs::copy(source, scratch.path()).map(|_| ()),
    }
    .map_err(|error| error.to_string())?;
    fs::rename(scratch.path(), &target).map_err(|error| error.to_string())?;
    scratch.retain();
    Ok(())
}

fn prepare_folder(folder: &Path) -> Result<(), String> {
    match fs::symlink_metadata(folder) {
        Ok(metadata) if metadata.is_dir() => Ok(()),
        Ok(_) => Err("A Space mirror folder must be a real directory".into()),
        Err(error) if error.kind() == ErrorKind::NotFound => {
            fs::create_dir(folder).map_err(|error| error.to_string())
        }
        Err(error) => Err(error.to_string()),
    }
}

fn remove_file(directory: &Path, relative_path: &str) -> Result<(), String> {
    let target = directory.join(relative_path);
    let folder = target.parent().ok_or("Mirror file has no folder")?;
    if folder != directory {
        match fs::symlink_metadata(folder) {
            Ok(metadata) if metadata.is_dir() => {}
            Ok(_) => return Err("A Space mirror folder must be a real directory".into()),
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(error.to_string()),
        }
    }
    match fs::remove_file(&target) {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error.to_string()),
        _ => Ok(()),
    }
}
