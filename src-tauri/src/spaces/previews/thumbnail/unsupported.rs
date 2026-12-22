use std::path::{Path, PathBuf};

use tokio_util::sync::CancellationToken;

pub(crate) fn reserve(_app: &tauri::AppHandle, _source: &Path) -> Result<Option<PathBuf>, String> {
    Ok(None)
}

pub(crate) fn generate_at(
    _app: &tauri::AppHandle,
    _source: &Path,
    _target: &Path,
    _cancellation: &CancellationToken,
    _claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
) -> Result<PathBuf, String> {
    Err("System thumbnails are unavailable on this platform".into())
}

pub(crate) fn generate(
    _app: &tauri::AppHandle,
    _source: &Path,
    _cancellation: &CancellationToken,
) -> Result<Option<PathBuf>, String> {
    Ok(None)
}
