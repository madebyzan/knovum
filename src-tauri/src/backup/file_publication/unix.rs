use std::path::Path;

pub(super) fn rename(source: &Path, destination: &Path, _replace: bool) -> Result<(), String> {
    std::fs::rename(source, destination).map_err(|error| error.to_string())?;
    super::sync_parent(source)?;
    super::sync_parent(destination)
}

pub fn sync_tree(root: &Path) -> Result<(), String> {
    for entry in walkdir::WalkDir::new(root).contents_first(true) {
        let entry = entry.map_err(|error| error.to_string())?;
        if entry.file_type().is_dir() {
            std::fs::File::open(entry.path())
                .and_then(|file| file.sync_all())
                .map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

pub fn sync_directory(path: &Path) -> Result<(), String> {
    std::fs::File::open(path)
        .and_then(|file| file.sync_all())
        .map_err(|error| error.to_string())
}
