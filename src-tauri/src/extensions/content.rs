use crate::foundation::app_error::{AppError, AppResult};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};
use unicode_normalization::UnicodeNormalization;

pub(super) const MAX_FILES: usize = 4096;
pub(super) const MAX_FILE_BYTES: usize = 16 * 1024 * 1024;
pub(super) const MAX_PACKAGE_BYTES: usize = 128 * 1024 * 1024;
pub(super) type PackageFiles = BTreeMap<String, Vec<u8>>;

pub(super) fn digest(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

pub(super) fn files_digest(files: &PackageFiles) -> String {
    let mut hasher = Sha256::new();
    for (path, bytes) in files {
        hasher.update((path.len() as u64).to_le_bytes());
        hasher.update(path.as_bytes());
        hasher.update((bytes.len() as u64).to_le_bytes());
        hasher.update(bytes);
    }
    hex::encode(hasher.finalize())
}

pub(super) fn validate_path(path: &str) -> Result<(), String> {
    if crate::foundation::archive_path::rejection(path).is_some() {
        Err(format!("package-path-invalid: {path}"))
    } else {
        Ok(())
    }
}

pub(in crate::extensions) fn filesystem_identity(path: &str) -> String {
    path.nfc().collect::<String>().to_lowercase()
}

pub(super) fn validate_files(files: &PackageFiles) -> Result<(), String> {
    if files.len() > MAX_FILES || files.values().map(Vec::len).sum::<usize>() > MAX_PACKAGE_BYTES {
        return Err("package-size-limit-exceeded".into());
    }
    for (path, bytes) in files {
        validate_path(path)?;
        if bytes.len() > MAX_FILE_BYTES {
            return Err(format!("package-file-size-limit: {path}"));
        }
    }
    validate_paths(files.keys().map(|path| (path.as_str(), false)))?;

    Ok(())
}

pub(in crate::extensions) fn validate_paths<'a>(
    paths: impl Iterator<Item = (&'a str, bool)>,
) -> Result<(), String> {
    let mut identities = BTreeMap::<String, (String, bool)>::new();
    for (path, is_directory) in paths {
        validate_path(path)?;
        let parts = path.split('/').collect::<Vec<_>>();
        for end in 1..=parts.len() {
            let prefix = parts[..end].join("/");
            let directory = end != parts.len() || is_directory;
            let identity = filesystem_identity(&prefix);
            if let Some((previous, previous_directory)) = identities.get(&identity) {
                if previous != &prefix || *previous_directory != directory {
                    return Err(format!("package-path-collision: {path}"));
                }
            } else {
                identities.insert(identity, (prefix, directory));
            }
        }
    }
    Ok(())
}

pub(super) fn root(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("agent-extensions"))
}

pub(super) fn publish(directory: &Path, files: &PackageFiles) -> Result<(), String> {
    validate_files(files)?;
    if directory.exists() {
        return verify(directory, files);
    }
    let parent = directory.parent().ok_or("content-root-invalid")?;
    std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let staging = parent.join(format!(".staging-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir(&staging).map_err(|error| error.to_string())?;
    let content_update = (|| {
        for (path, bytes) in files {
            let destination = staging.join(path);
            std::fs::create_dir_all(destination.parent().expect("content parent"))
                .map_err(|error| error.to_string())?;
            std::fs::write(destination, bytes).map_err(|error| error.to_string())?;
        }
        std::fs::rename(&staging, directory).map_err(|error| error.to_string())
    })();
    if content_update.is_err() {
        let _ = std::fs::remove_dir_all(staging);
    }
    content_update
}

fn verify(directory: &Path, files: &PackageFiles) -> Result<(), String> {
    let actual = directory_files(directory, &tokio_util::sync::CancellationToken::new())
        .map_err(|error| error.message)?;
    if files_digest(&actual) != files_digest(files) {
        return Err("extension-content-corrupt".into());
    }
    Ok(())
}

pub(crate) fn directory_files(
    root: &Path,
    cancellation: &tokio_util::sync::CancellationToken,
) -> AppResult<PackageFiles> {
    if !std::fs::symlink_metadata(root)
        .map_err(|error| error.to_string())?
        .is_dir()
    {
        return Err("package-source-must-be-directory".into());
    }
    let mut files = PackageFiles::new();
    let mut total = 0usize;
    for entry in walkdir::WalkDir::new(root).follow_links(false) {
        if cancellation.is_cancelled() {
            return Err(AppError::cancelled("Plugin source reading was cancelled"));
        }
        let entry = entry.map_err(|error| error.to_string())?;
        if entry.depth() == 0 || entry.file_type().is_dir() {
            continue;
        }
        if !entry.file_type().is_file() {
            return Err("package-special-file-not-supported".into());
        }
        let metadata = entry.metadata().map_err(|error| error.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            if metadata.nlink() != 1 {
                return Err("package-hardlink-not-supported".into());
            }
        }
        if metadata.len() > MAX_FILE_BYTES as u64 {
            return Err("package-file-size-limit".into());
        }
        let path = entry
            .path()
            .strip_prefix(root)
            .map_err(|error| error.to_string())?
            .to_str()
            .ok_or("package-path-must-be-utf8")?
            .replace(std::path::MAIN_SEPARATOR, "/");
        validate_path(&path)?;
        let bytes = read_bounded(entry.path(), MAX_FILE_BYTES)?;
        total += bytes.len();
        if total > MAX_PACKAGE_BYTES || files.len() >= MAX_FILES {
            return Err("package-size-limit-exceeded".into());
        }
        files.insert(path, bytes);
    }
    validate_files(&files)?;
    Ok(files)
}

fn read_bounded(path: &Path, limit: usize) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let file = std::fs::File::open(path).map_err(|error| error.to_string())?;
    let mut bytes = Vec::new();
    let mut reader = file.take(limit as u64 + 1);
    reader
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    if bytes.len() > limit {
        return Err(format!("package-file-size-limit: {}", path.display()));
    }
    Ok(bytes)
}
