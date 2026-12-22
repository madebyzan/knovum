use std::path::{Path, PathBuf};

use tokio_util::sync::CancellationToken;

pub(crate) fn reserve(app: &tauri::AppHandle, source: &Path) -> Result<Option<PathBuf>, String> {
    super::reserve_with_suffix(app, source, "system-thumbnail.png")
}

pub(crate) fn generate_at(
    app: &tauri::AppHandle,
    source: &Path,
    target: &Path,
    cancellation: &CancellationToken,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
) -> Result<PathBuf, String> {
    super::generate_at_supported(app, source, target, cancellation, claim_path)
}

pub(crate) fn generate(
    app: &tauri::AppHandle,
    source: &Path,
    cancellation: &CancellationToken,
) -> Result<Option<PathBuf>, String> {
    super::generate_supported(app, source, cancellation)
}
