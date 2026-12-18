#[cfg(not(windows))]
mod unix;
#[cfg(windows)]
mod windows;

#[cfg(not(windows))]
use unix as os;
#[cfg(windows)]
use windows as os;

use std::path::Path;

pub use os::{sync_directory, sync_tree};

pub fn replace_file(source: &Path, destination: &Path) -> Result<(), String> {
    os::rename(source, destination, true)
}

pub fn rename_new(source: &Path, destination: &Path) -> Result<(), String> {
    match std::fs::symlink_metadata(destination) {
        Ok(_) => {
            return Err(format!(
                "Publication destination already exists: {}",
                destination.display()
            ))
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.to_string()),
    }
    os::rename(source, destination, false)
}

pub fn remove(path: &Path) -> Result<(), String> {
    if path.is_dir() {
        std::fs::remove_dir_all(path)
    } else {
        std::fs::remove_file(path)
    }
    .map_err(|error| error.to_string())?;
    sync_parent(path)
}

pub(super) fn sync_parent(path: &Path) -> Result<(), String> {
    sync_directory(
        path.parent()
            .ok_or("Published path has no parent directory")?,
    )
}
