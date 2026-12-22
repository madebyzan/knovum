use std::{
    fs,
    path::{Path, PathBuf},
};

use walkdir::WalkDir;

use knovum_foundation::app_error::{AppError, AppResult};

mod output_projection;

pub use output_projection::{obsolete_tool_artifacts, record_message, record_tool};

pub fn prepare(path: &Path) -> AppResult<()> {
    if path.exists() {
        fs::remove_dir_all(path).map_err(|error| AppError::internal(error.to_string()))?;
    }
    fs::create_dir_all(path.join("ro")).map_err(|error| AppError::internal(error.to_string()))?;
    fs::create_dir_all(path.join("stage")).map_err(|error| AppError::internal(error.to_string()))
}

/// Relative paths of the files an Agent left in its session workspace, in path order.
pub fn collect(root: &Path) -> AppResult<Vec<String>> {
    let mut artifacts = Vec::new();
    for entry in WalkDir::new(root).follow_links(false) {
        let entry = entry.map_err(|error| AppError::internal(error.to_string()))?;
        if !entry.file_type().is_file() {
            continue;
        }
        if hidden(entry.path(), root) {
            continue;
        }
        artifacts.push(
            entry
                .path()
                .strip_prefix(root)
                .map_err(|error| AppError::internal(error.to_string()))?
                .to_string_lossy()
                .into_owned(),
        );
    }
    artifacts.sort();
    Ok(artifacts)
}

pub fn discard(path: &Path) -> AppResult<()> {
    if path.exists() {
        fs::remove_dir_all(path).map_err(|error| AppError::internal(error.to_string()))?;
    }
    Ok(())
}

/// Empties a workspace an Agent session keeps working in. The directory itself stays: it is the
/// session's working directory.
pub fn clear(path: &Path) -> AppResult<()> {
    let internal = |error: std::io::Error| AppError::internal(error.to_string());
    for entry in fs::read_dir(path).map_err(internal)? {
        let entry = entry.map_err(internal)?;
        if entry.file_type().map_err(internal)?.is_dir() {
            fs::remove_dir_all(entry.path()).map_err(internal)?;
        } else {
            fs::remove_file(entry.path()).map_err(internal)?;
        }
    }
    Ok(())
}

#[cfg(test)]
pub fn resolve(root: &Path, relative_path: &str) -> AppResult<PathBuf> {
    if !collect(root)?
        .iter()
        .any(|collected| collected == relative_path)
    {
        return Err(AppError::invalid(
            "Agent artifact is not present in the session manifest",
        ));
    }
    resolve_collected(root, relative_path)
}

pub fn resolve_collected(root: &Path, relative_path: &str) -> AppResult<PathBuf> {
    let relative = Path::new(relative_path);
    if relative.is_absolute()
        || relative.components().any(|component| {
            matches!(
                component,
                std::path::Component::ParentDir | std::path::Component::RootDir
            )
        })
    {
        return Err(AppError::invalid("Invalid Agent artifact path"));
    }
    let root = root
        .canonicalize()
        .map_err(|error| AppError::internal(error.to_string()))?;
    let candidate = root
        .join(relative)
        .canonicalize()
        .map_err(|error| AppError::invalid(error.to_string()))?;
    if !candidate.starts_with(&root) || !candidate.is_file() {
        return Err(AppError::invalid(
            "Agent artifact is outside its session workspace",
        ));
    }
    Ok(candidate)
}

fn hidden(path: &Path, root: &Path) -> bool {
    path.strip_prefix(root).is_ok_and(|relative| {
        relative
            .components()
            .any(|component| component.as_os_str().to_string_lossy().starts_with('.'))
    })
}
