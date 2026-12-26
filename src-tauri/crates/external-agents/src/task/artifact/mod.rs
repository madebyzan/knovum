use std::{fs, io::Read, path::Path};

use sha2::{Digest, Sha256};

use crate::artifacts;
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

#[cfg(test)]
pub(super) fn read(root: &Path, name: &str, limit: u64) -> AppResult<Vec<u8>> {
    read_staged(root, name, None, limit)
}

/// Reads an explicitly named deliverable from `stage_root` (no directory wildcard scanning).
/// Enforces canonical containment, symlink refusal (`O_NOFOLLOW` on Unix), extension match,
/// byte budget, and SHA-256 read stability.
pub(super) fn read_staged(
    stage_root: &Path,
    relative_name: &str,
    allowed_extensions: Option<&[&str]>,
    limit: u64,
) -> AppResult<Vec<u8>> {
    let invalid = |message: String| AppError::new(AppErrorCode::InvalidResponse, message);
    if let Some(extensions) = allowed_extensions {
        if !has_allowed_extension(relative_name, extensions) {
            return Err(invalid(format!(
                "Desktop Agent deliverable '{relative_name}' has an unsupported extension"
            )));
        }
    }
    let candidate = stage_root.join(relative_name);
    let link_meta = fs::symlink_metadata(&candidate).map_err(|error| {
        invalid(format!(
            "Desktop Agent did not submit a valid deliverable: {error}"
        ))
    })?;
    if link_meta.file_type().is_symlink() {
        return Err(invalid(
            "Desktop Agent deliverable must be a regular file, not a symlink".into(),
        ));
    }
    let path = artifacts::resolve_collected(stage_root, relative_name).map_err(|error| {
        invalid(format!(
            "Desktop Agent did not submit a valid deliverable: {error}"
        ))
    })?;
    read_verified_file(&path, limit)
}

fn has_allowed_extension(relative_path: &str, allowed_extensions: &[&str]) -> bool {
    Path::new(relative_path)
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            allowed_extensions
                .iter()
                .any(|allowed| ext.eq_ignore_ascii_case(allowed))
        })
}

fn open_nofollow(path: &Path) -> std::io::Result<fs::File> {
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(target_os = "macos")]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(0x0100 /* O_NOFOLLOW on macOS */);
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(0o400_000 /* O_NOFOLLOW on Linux */);
    }
    options.open(path)
}

fn read_verified_file(path: &Path, limit: u64) -> AppResult<Vec<u8>> {
    let invalid = |message: String| AppError::new(AppErrorCode::InvalidResponse, message);
    let link_meta = fs::symlink_metadata(path).map_err(|error| invalid(error.to_string()))?;
    if link_meta.file_type().is_symlink() {
        return Err(invalid(
            "Desktop Agent deliverable must be a regular file, not a symlink".into(),
        ));
    }
    let file = open_nofollow(path).map_err(|error| invalid(error.to_string()))?;
    let metadata = file
        .metadata()
        .map_err(|error| invalid(error.to_string()))?;
    if !metadata.is_file() || metadata.len() == 0 || metadata.len() > limit {
        return Err(invalid(
            "Desktop Agent result is not a nonempty regular file within its task byte budget"
                .into(),
        ));
    }
    let revision = knovum_foundation::file_revision::content_revision(path).map_err(&invalid)?;
    let mut bytes = Vec::new();
    file.take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| invalid(error.to_string()))?;
    if bytes.is_empty() || bytes.len() as u64 > limit {
        return Err(invalid(
            "Desktop Agent result is empty or exceeds its task byte budget".into(),
        ));
    }
    if format!("sha256:{}", hex::encode(Sha256::digest(&bytes))) != revision {
        return Err(invalid("Desktop Agent result changed while reading".into()));
    }
    if fs::metadata(path)
        .map_err(|error| invalid(error.to_string()))?
        .len()
        != bytes.len() as u64
    {
        return Err(invalid(
            "Desktop Agent result size changed while reading".into(),
        ));
    }
    knovum_foundation::file_revision::verify_content_revision(path, &revision).map_err(invalid)?;
    Ok(bytes)
}

#[cfg(test)]
#[path = "tests/mod.rs"]
mod tests;
