use std::{fs, path::Path, process::Command};

use tokio_util::sync::CancellationToken;

use super::{claim_output_paths, ensure_not_cancelled, THUMBNAIL_LONG_EDGE_PX};

pub(super) fn save(
    source: &Path,
    target: &Path,
    cancellation: &CancellationToken,
    claim_path: &mut dyn FnMut(&Path) -> Result<(), String>,
    ffmpeg: Option<&Path>,
) -> Result<(), String> {
    ensure_not_cancelled(cancellation)?;
    let partial = claim_output_paths(target, claim_path)?;
    let result = if is_video(source) {
        render_video(source, &partial, ffmpeg)
    } else if is_audio(source) {
        render_audio(source, &partial, ffmpeg)
    } else {
        render_image(source, &partial)
    }
    .and_then(|()| ensure_not_cancelled(cancellation))
    .and_then(|()| fs::rename(&partial, target).map_err(|error| error.to_string()));
    if result.is_err() {
        let _ = fs::remove_file(&partial);
    }
    result
}

fn render_audio(source: &Path, target: &Path, ffmpeg: Option<&Path>) -> Result<(), String> {
    let ffmpeg = ffmpeg
        .ok_or_else(|| "Bundled FFmpeg is unavailable for Linux audio thumbnails".to_owned())?;
    let output = Command::new(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-y", "-i"])
        .arg(source)
        .args([
            "-filter_complex",
            "showwavespic=s=2048x2048:colors=white",
            "-frames:v",
            "1",
        ])
        .arg(target)
        .output()
        .map_err(|error| format!("Linux audio thumbnail could not launch ffmpeg: {error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!(
            "Linux audio thumbnail failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ))
    }
}

fn render_image(source: &Path, target: &Path) -> Result<(), String> {
    let image = image::open(source)
        .map_err(|error| format!("Linux thumbnail could not open image: {error}"))?;
    image
        .thumbnail(THUMBNAIL_LONG_EDGE_PX, THUMBNAIL_LONG_EDGE_PX)
        .save_with_format(target, image::ImageFormat::Png)
        .map_err(|error| format!("Linux thumbnail could not encode image: {error}"))
}

fn render_video(source: &Path, target: &Path, ffmpeg: Option<&Path>) -> Result<(), String> {
    let ffmpeg = ffmpeg
        .ok_or_else(|| "Bundled FFmpeg is unavailable for Linux video thumbnails".to_owned())?;
    let output = Command::new(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-y", "-ss", "0", "-i"])
        .arg(source)
        .args([
            "-frames:v",
            "1",
            "-vf",
            "scale='min(2048,iw)':-2",
            "-f",
            "image2",
        ])
        .arg(target)
        .output()
        .map_err(|error| format!("Linux video thumbnail could not launch ffmpeg: {error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!(
            "Linux video thumbnail failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ))
    }
}

fn is_video(source: &Path) -> bool {
    matches!(
        source
            .extension()
            .and_then(|value| value.to_str())
            .map(str::to_ascii_lowercase)
            .as_deref(),
        Some("mp4" | "mov" | "mkv" | "webm" | "avi" | "m4v")
    )
}

fn is_audio(source: &Path) -> bool {
    matches!(
        source
            .extension()
            .and_then(|value| value.to_str())
            .map(str::to_ascii_lowercase)
            .as_deref(),
        Some("mp3" | "wav" | "ogg" | "oga" | "flac" | "m4a" | "aac")
    )
}

#[cfg(test)]
#[path = "linux_tests.rs"]
mod tests;
