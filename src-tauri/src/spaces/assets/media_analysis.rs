use std::path::Path;

use tokio_util::sync::CancellationToken;

use crate::foundation::file_revision::verify_content_revision;
use knovum_local_resources::tools;
use knovum_media::media::{
    prepared_audio, prepared_audio::PreparedMediaAudio, workspace::analysis_directory,
};

/// The Space owns asset authorization and runtime resolution; decoding stays in the media engine.
pub(crate) fn prepare(
    app: &tauri::AppHandle,
    source: &Path,
    source_revision: &str,
    cancellation: &CancellationToken,
) -> Result<PreparedMediaAudio, String> {
    let source = super::authorize_spaces_asset(app, source)?;
    let ffmpeg = tools::resolve_ffmpeg(&crate::foundation::tauri_paths::TauriAppPaths(app))?
        .ok_or("FFmpeg is required for media analysis and is not installed")?;
    let audio = prepared_audio::prepare(
        &ffmpeg,
        &source,
        source_revision,
        &analysis_directory(&crate::foundation::tauri_paths::TauriAppPaths(app))?,
        cancellation,
    )?;
    verify_content_revision(&source, source_revision)?;
    Ok(audio)
}
