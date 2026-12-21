use std::{fs, path::Path};

use tokio_util::sync::CancellationToken;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(any(test, target_os = "linux", target_os = "macos", target_os = "windows"))]
pub(crate) mod policy;
#[cfg(target_os = "windows")]
mod windows;

/// Target physical long edge for HiDPI document, file, and media thumbnails across platforms.
pub(super) const THUMBNAIL_LONG_EDGE_PX: u32 = 2048;

/// macOS Quick Look takes logical point dimensions plus a Retina backing scale factor.
/// Requesting 1024 pt at 2.0x yields a crisp 2048 px physical bitmap and signals HiDPI vector
/// rasterization to Quick Look document generators.
#[cfg(target_os = "macos")]
pub(super) const MACOS_REQUEST_SCALE: f64 = 2.0;
#[cfg(target_os = "macos")]
pub(super) const MACOS_REQUEST_POINT_EDGE: f64 =
    THUMBNAIL_LONG_EDGE_PX as f64 / MACOS_REQUEST_SCALE;

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
pub(crate) fn save_owned(
    source: &Path,
    target: &Path,
    cancellation: &CancellationToken,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
    render_pdf_cover: &dyn Fn(&Path) -> Result<Vec<u8>, String>,
    ffmpeg: Option<&Path>,
) -> Result<(), String> {
    if is_pdf(source) {
        match save_pdf_cover(source, target, cancellation, claim_path, render_pdf_cover) {
            Ok(()) => return Ok(()),
            Err(error) if is_cancelled_error(&error) => return Err(error),
            Err(_) => {}
        }
    }
    save_platform(source, target, cancellation, claim_path, ffmpeg)
}

#[cfg(target_os = "macos")]
fn save_platform(
    source: &Path,
    target: &Path,
    cancellation: &CancellationToken,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
    _ffmpeg: Option<&Path>,
) -> Result<(), String> {
    macos::save(source, target, cancellation, claim_path)
}

#[cfg(target_os = "windows")]
fn save_platform(
    source: &Path,
    target: &Path,
    cancellation: &CancellationToken,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
    _ffmpeg: Option<&Path>,
) -> Result<(), String> {
    windows::save(source, target, cancellation, claim_path)
}

#[cfg(target_os = "linux")]
fn save_platform(
    source: &Path,
    target: &Path,
    cancellation: &CancellationToken,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
    ffmpeg: Option<&Path>,
) -> Result<(), String> {
    linux::save(source, target, cancellation, claim_path, ffmpeg)
}

fn is_pdf(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("pdf"))
}

fn is_cancelled_error(error: &str) -> bool {
    error == "SYSTEM_PREVIEW_CANCELLED"
}

/// Renders page 1 of a PDF directly with the native vector PDF renderer (`CGPDFPage` on macOS,
/// `Windows.Data.Pdf` on Windows) so PDF canvas cards always match Retina sharpness even when the
/// OS thumbnail daemon downscales or lacks a PDF shell handler.
fn save_pdf_cover(
    source: &Path,
    target: &Path,
    cancellation: &CancellationToken,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
    render_pdf_cover: &dyn Fn(&Path) -> Result<Vec<u8>, String>,
) -> Result<(), String> {
    ensure_not_cancelled(cancellation)?;
    let png_bytes = render_pdf_cover(source)?;
    ensure_not_cancelled(cancellation)?;
    let partial = claim_output_paths(target, claim_path)?;
    let published = fs::write(&partial, &png_bytes)
        .map_err(|error| format!("PDF thumbnail write failed: {error}"))
        .and_then(|()| ensure_not_cancelled(cancellation))
        .and_then(|()| fs::rename(&partial, target).map_err(|error| error.to_string()));
    if published.is_err() {
        let _ = fs::remove_file(&partial);
    }
    published
}

fn claim_output_paths(
    target: &Path,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
) -> Result<std::path::PathBuf, String> {
    claim_path(target)?;
    let partial = target.with_extension("partial");
    claim_path(&partial)?;
    Ok(partial)
}

fn ensure_not_cancelled(cancellation: &CancellationToken) -> Result<(), String> {
    if cancellation.is_cancelled() {
        Err("SYSTEM_PREVIEW_CANCELLED".to_owned())
    } else {
        Ok(())
    }
}

#[cfg(test)]
mod tests;
