use std::{fs, io::Read, path::Path, time::SystemTime};

use sha2::{Digest, Sha256};

use crate::artifacts;
use knovum_foundation_core::app_error::{AppError, AppResult};

#[cfg(test)]
pub(super) fn read(root: &Path, name: &str, limit: u64) -> AppResult<Vec<u8>> {
    let invalid = |message| {
        AppError::new(
            knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
            message,
        )
    };
    let path = artifacts::resolve(root, name).map_err(|e| {
        invalid(format!(
            "Desktop Agent did not submit a valid task result: {e}"
        ))
    })?;
    read_verified_file(&path, limit)
}

/// Resolves a media deliverable from the task workspace. Checks `preferred_name` first; when the
/// agent wrote a differently named or alternate-format file (or returned an embedded media block
/// persisted by the ACP receiver), picks the newest regular non-empty file matching
/// `allowed_extensions` within the byte budget.
pub(super) fn read_media(
    root: &Path,
    preferred_name: &str,
    allowed_extensions: &[&str],
    limit: u64,
) -> AppResult<Vec<u8>> {
    let collected = artifacts::collect(root)?;
    if collected.iter().any(|item| item == preferred_name) {
        let path = artifacts::resolve_collected(root, preferred_name)?;
        return read_verified_file(&path, limit);
    }

    let mut best: Option<(SystemTime, String, std::path::PathBuf)> = None;
    for relative in collected {
        if !has_allowed_extension(&relative, allowed_extensions) {
            continue;
        }
        let Ok(path) = artifacts::resolve_collected(root, &relative) else {
            continue;
        };
        let Ok(metadata) = fs::metadata(&path) else {
            continue;
        };
        if !metadata.is_file() || metadata.len() == 0 || metadata.len() > limit {
            continue;
        }
        let modified = metadata.modified().unwrap_or(SystemTime::UNIX_EPOCH);
        let replace = match &best {
            None => true,
            Some((best_time, best_name, _)) => {
                modified > *best_time || (modified == *best_time && relative > *best_name)
            }
        };
        if replace {
            best = Some((modified, relative, path));
        }
    }

    let Some((_, _, path)) = best else {
        return Err(AppError::new(knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
            format!(
                "Desktop Agent did not produce a valid deliverable ({preferred_name}) in its task workspace"
            ),
        ));
    };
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

fn read_verified_file(path: &Path, limit: u64) -> AppResult<Vec<u8>> {
    let invalid = |message| {
        AppError::new(
            knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
            message,
        )
    };
    let file = fs::File::open(path).map_err(|e| invalid(e.to_string()))?;
    let metadata = file.metadata().map_err(|e| invalid(e.to_string()))?;
    if !metadata.is_file() || metadata.len() == 0 || metadata.len() > limit {
        return Err(invalid(
            "Desktop Agent result is not a nonempty regular file within its task byte budget"
                .into(),
        ));
    }
    let revision =
        knovum_foundation_core::file_revision::content_revision(path).map_err(&invalid)?;
    let mut bytes = Vec::new();
    file.take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| invalid(e.to_string()))?;
    if bytes.is_empty() || bytes.len() as u64 > limit {
        return Err(invalid(
            "Desktop Agent result is empty or exceeds its task byte budget".into(),
        ));
    }
    if format!("sha256:{}", hex::encode(Sha256::digest(&bytes))) != revision {
        return Err(invalid("Desktop Agent result changed while reading".into()));
    }
    if fs::metadata(path)
        .map_err(|e| invalid(e.to_string()))?
        .len()
        != bytes.len() as u64
    {
        return Err(invalid(
            "Desktop Agent result size changed while reading".into(),
        ));
    }
    knovum_foundation_core::file_revision::verify_content_revision(path, &revision)
        .map_err(invalid)?;
    Ok(bytes)
}

#[cfg(test)]
mod tests;
