use std::{fs, path::PathBuf};

use super::{
    access::{asset_directory, authorize_spaces_asset},
    preview_paths,
};

pub fn open_asset(app: &tauri::AppHandle, source: PathBuf) -> Result<(), String> {
    crate::platform_os::associated_app::open(app, &authorize_spaces_asset(app, &source)?)
}

/// Removes an asset and what was generated from it. An asset that is not there is already removed:
/// a path is reserved before its bytes arrive (a media import names its asset when the link is
/// dropped), so a failed or cancelled arrival leaves a reference to a file that was never written.
pub fn remove_asset(app: &tauri::AppHandle, source: PathBuf) -> Result<(), String> {
    match fs::symlink_metadata(&source) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.to_string()),
        Ok(_) => {}
    }
    let canonical = authorize_spaces_asset(app, &source)?;
    let parent = canonical.parent().map(PathBuf::from);
    preview_paths::remove_generated_previews(app, &canonical)?;
    if canonical.is_dir() {
        fs::remove_dir_all(&canonical).map_err(|error| error.to_string())?;
    } else {
        fs::remove_file(&canonical).map_err(|error| error.to_string())?;
    }
    cleanup_empty_import_namespace(app, parent.as_deref());
    Ok(())
}

fn cleanup_empty_import_namespace(app: &tauri::AppHandle, parent: Option<&std::path::Path>) {
    let Some(parent) = parent else { return };
    let Ok(root) = asset_directory(app) else {
        return;
    };
    if parent.parent() != Some(root.as_path())
        || !parent
            .file_name()
            .and_then(|value| value.to_str())
            .is_some_and(|name| name.starts_with("import-"))
    {
        return;
    }
    match fs::read_dir(parent) {
        Ok(mut entries) => {
            if entries.next().is_none() {
                if let Err(error) = fs::remove_dir(parent) {
                    if error.kind() != std::io::ErrorKind::NotFound {
                        log::debug!(
                            "failed to remove empty Space import namespace {}: {error}",
                            parent.display()
                        );
                    }
                }
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => {
            log::debug!(
                "failed to inspect Space import namespace {}: {error}",
                parent.display()
            );
        }
    }
}
