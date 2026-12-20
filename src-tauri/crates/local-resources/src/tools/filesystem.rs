pub(super) use crate::filesystem::{remove_directory, verify_file};
use std::{
    fs,
    path::{Path, PathBuf},
};

use knovum_foundation_core::app_paths::AppPaths;
use tokio_util::sync::CancellationToken;

use super::catalog::ToolDescriptor;

pub(super) fn verified_installation_path(
    paths: &dyn AppPaths,
    descriptor: &ToolDescriptor,
) -> Result<Option<PathBuf>, String> {
    let path = installation_path(paths, descriptor)?;
    if !path.is_file() {
        return Ok(None);
    }
    let metadata = fs::metadata(&path).map_err(|error| error.to_string())?;
    Ok(
        super::super::verification::receipt_matches(&path, &descriptor.binary_sha256, &metadata)?
            .then_some(path),
    )
}

pub(super) fn installation_path(
    paths: &dyn AppPaths,
    descriptor: &ToolDescriptor,
) -> Result<PathBuf, String> {
    Ok(installation_directory(paths, descriptor)?.join(descriptor.binary_name))
}

pub(super) fn installation_directory(
    paths: &dyn AppPaths,
    descriptor: &ToolDescriptor,
) -> Result<PathBuf, String> {
    paths.app_data_dir().map(|root| {
        root.join("local-resources")
            .join("tools")
            .join(descriptor.directory)
            .join(&descriptor.version)
    })
}

pub(super) async fn record_file_verification(
    path: PathBuf,
    expected_sha256: String,
    cancellation: CancellationToken,
) -> Result<bool, String> {
    knovum_foundation_core::blocking::run(move || {
        super::super::verification::record_verification(
            &path,
            &expected_sha256,
            &cancellation,
            super::super::verification::RESOURCE_PREPARATION_CANCELLED,
        )
    })
    .await
}

pub(super) async fn finalize_executable(
    path: PathBuf,
    expected_sha256: String,
    cancellation: CancellationToken,
) -> Result<bool, String> {
    if !verify_file(path.clone(), expected_sha256, cancellation).await? {
        return Ok(false);
    }
    knovum_foundation_core::blocking::run(move || {
        make_executable(&path)?;
        fs::File::open(path)
            .and_then(|file| file.sync_all())
            .map_err(|error| error.to_string())
    })
    .await?;
    Ok(true)
}

#[cfg(unix)]
pub(super) fn make_executable(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o755)).map_err(|error| error.to_string())
}

#[cfg(not(unix))]
pub(super) fn make_executable(_: &Path) -> Result<(), String> {
    Ok(())
}
