#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
mod unsupported;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "linux")]
use linux as os;
#[cfg(target_os = "macos")]
use macos as os;
#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
use unsupported as os;
#[cfg(target_os = "windows")]
use windows as os;

use std::path::{Path, PathBuf};

use tokio_util::sync::CancellationToken;

pub(crate) use os::{generate, generate_at, reserve};

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
pub(super) fn reserve_with_suffix(
    app: &tauri::AppHandle,
    source: &Path,
    suffix: &str,
) -> Result<Option<PathBuf>, String> {
    if !crate::platform_os::system_preview::thumbnail::policy::supports(source) {
        return Ok(None);
    }
    crate::spaces::assets::preview_paths::preview_path(
        app,
        source,
        &format!("{}.{suffix}", uuid::Uuid::new_v4()),
    )
    .map(Some)
}

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
fn render_pdf_cover(source: &Path) -> Result<Vec<u8>, String> {
    let renderer = knovum_documents::rendering::PdfRenderer::open(source)?;
    Ok(renderer.render_cover_page(1)?.bytes)
}

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
pub(super) fn generate_at_supported(
    app: &tauri::AppHandle,
    source: &Path,
    target: &Path,
    cancellation: &CancellationToken,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
) -> Result<PathBuf, String> {
    crate::spaces::assets::ensure_active(cancellation)?;
    #[cfg(target_os = "linux")]
    let ffmpeg = knovum_local_resources::tools::resolve_ffmpeg(
        &crate::foundation::tauri_paths::TauriAppPaths(app),
    )?;
    #[cfg(not(target_os = "linux"))]
    let ffmpeg = None;
    if let Err(error) = crate::platform_os::system_preview::thumbnail::save_owned(
        source,
        target,
        cancellation,
        claim_path,
        &render_pdf_cover,
        ffmpeg.as_deref(),
    ) {
        if target.is_file() {
            if let Err(cleanup) = std::fs::remove_file(target) {
                log::warn!("failed thumbnail cleanup: {cleanup}");
            }
        }
        return Err(error);
    }
    Ok(target.to_path_buf())
}

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
pub(super) fn generate_supported(
    app: &tauri::AppHandle,
    source: &Path,
    cancellation: &CancellationToken,
) -> Result<Option<PathBuf>, String> {
    let Some(target) = reserve(app, source)? else {
        return Ok(None);
    };
    generate_at(app, source, &target, cancellation, &mut |_| Ok(())).map(Some)
}
