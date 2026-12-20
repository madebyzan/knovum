use std::path::PathBuf;

use super::super::access::authorize_source;
use crate::foundation::tauri_paths::TauriAppPaths;

pub(super) fn persist_bytes(
    app: &tauri::AppHandle,
    bytes: Vec<u8>,
    declared_media_type: &str,
) -> Result<String, String> {
    knovum_documents::markdown_media::persist_declared_image_bytes(
        &TauriAppPaths(app),
        bytes,
        declared_media_type,
    )
}

pub(super) fn import_file(app: &tauri::AppHandle, source: PathBuf) -> Result<String, String> {
    authorize_source(app, &source)?;
    knovum_documents::markdown_media::import_trusted_image_file(&TauriAppPaths(app), &source)
}
