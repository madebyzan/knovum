use std::{
    fs,
    path::{Path, PathBuf},
};

use tauri::{AppHandle, Manager};

use crate::spaces::{assets::access, previews};

const PUBLISH_STAGING_DIR: &str = "publish-staging";

pub(crate) fn sanitize_filename(raw: &str) -> String {
    let filtered: String = raw
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_') {
                ch
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = filtered.trim_matches('.');
    if trimmed.is_empty() {
        "asset.png".to_owned()
    } else {
        trimmed.to_owned()
    }
}

pub(crate) fn staging_directory(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|error| error.to_string())?
        .join(PUBLISH_STAGING_DIR);
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir)
}

pub(crate) fn authorize_staged_or_space_asset(
    app: &AppHandle,
    candidate: &Path,
) -> Result<PathBuf, String> {
    if let Ok(path) = access::authorize_spaces_asset(app, candidate) {
        return Ok(path);
    }
    let staging =
        dunce::canonicalize(staging_directory(app)?).map_err(|error| error.to_string())?;
    let canonical = dunce::canonicalize(candidate).map_err(|error| error.to_string())?;
    if canonical.starts_with(&staging) && canonical.is_file() {
        return Ok(canonical);
    }
    Err("Only Space-owned or staged publish assets can be accessed".into())
}

pub(crate) fn authorize_visual_asset(app: &AppHandle, raw: Option<&str>) -> Option<PathBuf> {
    let trimmed = raw?.trim();
    if trimmed.is_empty() {
        return None;
    }
    let candidate = Path::new(trimmed);
    let ext = candidate
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)?;
    if !matches!(
        ext.as_str(),
        "png" | "jpg" | "jpeg" | "jfif" | "webp" | "gif"
    ) {
        return None;
    }
    previews::authorize_generated_preview(app, candidate)
        .or_else(|_| authorize_staged_or_space_asset(app, candidate))
        .ok()
}
