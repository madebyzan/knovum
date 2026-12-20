use std::{fs, path::PathBuf};

use knovum_foundation_core::app_paths::AppPaths;

pub mod archive;
pub mod catalog;
mod direct_download;
mod download;
pub mod installation;
pub mod snapshots;
pub mod sources;
#[cfg(test)]
mod tests;

#[derive(Clone, Copy)]
pub struct ModelDescriptor {
    pub snapshot: snapshots::SnapshotKind,
    pub file: &'static str,

    pub sha256: &'static str,
    pub download_size: u64,
}

#[derive(Clone, serde::Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    pub installed: bool,
    pub verified: bool,
    pub path: String,
    pub size_bytes: Option<u64>,
    pub download_size_bytes: u64,
}

pub(crate) fn snapshot_directory(
    paths: &dyn AppPaths,
    snapshot: snapshots::SnapshotKind,
) -> Result<PathBuf, String> {
    paths.app_data_dir().map(|root| {
        root.join("local-resources")
            .join("models")
            .join(snapshot.name())
            .join(snapshot.digest())
    })
}

pub(crate) fn installation_path(
    paths: &dyn AppPaths,
    descriptor: ModelDescriptor,
) -> Result<PathBuf, String> {
    Ok(snapshot_directory(paths, descriptor.snapshot)?.join(descriptor.file))
}

pub fn status(paths: &dyn AppPaths, descriptor: ModelDescriptor) -> Result<ModelStatus, String> {
    let path = installation_path(paths, descriptor)?;
    let metadata = match fs::metadata(&path) {
        Ok(metadata) => Some(metadata),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => {
            return Err(format!(
                "Unable to inspect model {}: {error}",
                path.display()
            ));
        }
    };
    let verified = match metadata.as_ref() {
        Some(value) => super::verification::receipt_matches(&path, descriptor.sha256, value)?,
        None => false,
    };
    Ok(ModelStatus {
        installed: metadata.is_some(),
        verified,
        path: path.to_string_lossy().into_owned(),
        size_bytes: metadata.map(|value| value.len()),
        download_size_bytes: descriptor.download_size,
    })
}

pub fn require_verified_path(
    paths: &dyn AppPaths,
    descriptor: ModelDescriptor,
) -> Result<PathBuf, String> {
    let model_status = status(paths, descriptor)?;
    if !model_status.verified {
        return Err(format!(
            "Required model {} is not installed or failed verification",
            descriptor.file
        ));
    }
    Ok(PathBuf::from(model_status.path))
}
