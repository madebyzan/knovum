use std::path::PathBuf;

use super::super::access::authorize_source;
pub(super) use crate::documents::markdown_media::persist_declared_image_bytes as persist_bytes;

pub(super) fn import_file(app: &tauri::AppHandle, source: PathBuf) -> Result<String, String> {
    authorize_source(app, &source)?;
    crate::documents::markdown_media::import_trusted_image_file(app, &source)
}
