use std::{fs, path::PathBuf, process::Command};

use knovum_local_resources::tools;
use knovum_media::ffmpeg;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::foundation::app_error::AppError;
use crate::spaces::assets::{access, asset_directory};

#[derive(Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct CapturedVideoFrame {
    pub path: String,
    pub source_revision: String,
    pub width: u32,
    pub height: u32,
}

fn format_ffmpeg_seek_seconds(timestamp_ms: u64) -> String {
    format!("{:.3}", timestamp_ms as f64 / 1000.0)
}

fn extract_frame_png(
    ffmpeg_bin: &std::path::Path,
    source: &std::path::Path,
    target: &std::path::Path,
    timestamp_ms: u64,
) -> Result<(), String> {
    let cancel = CancellationToken::new();
    let mut command = Command::new(ffmpeg_bin);
    command
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-y",
            "-ss",
            &format_ffmpeg_seek_seconds(timestamp_ms),
            "-i",
        ])
        .arg(source)
        .args(["-frames:v", "1", "-f", "image2", "-vcodec", "png"])
        .arg(target);
    ffmpeg::run(&mut command, &cancel, "Unable to extract video frame")?;
    if target.metadata().map(|meta| meta.len()).unwrap_or(0) > 0 {
        return Ok(());
    }
    let mut fallback = Command::new(ffmpeg_bin);
    fallback
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-y",
            "-sseof",
            "-0.1",
            "-i",
        ])
        .arg(source)
        .args(["-frames:v", "1", "-f", "image2", "-vcodec", "png"])
        .arg(target);
    ffmpeg::run(&mut fallback, &cancel, "Unable to extract video frame")
}

fn capture_blocking(
    app: &tauri::AppHandle,
    source_path: PathBuf,
    timestamp_ms: u64,
) -> Result<CapturedVideoFrame, String> {
    let source = access::authorize_media_source(app, &source_path)?;
    let ffmpeg_bin = tools::resolve_ffmpeg(&crate::foundation::tauri_paths::TauriAppPaths(app))?
        .ok_or_else(|| "FFmpeg is required to capture a video frame".to_owned())?;
    let target = asset_directory(app)?.join(format!("video-frame-{}.png", Uuid::new_v4()));
    if let Err(error) = extract_frame_png(&ffmpeg_bin, &source, &target, timestamp_ms) {
        let _ = fs::remove_file(&target);
        return Err(error);
    }
    let bytes = match fs::read(&target) {
        Ok(bytes) if !bytes.is_empty() => bytes,
        Ok(_) => {
            let _ = fs::remove_file(&target);
            return Err("Captured video frame is empty".to_owned());
        }
        Err(error) => {
            let _ = fs::remove_file(&target);
            return Err(error.to_string());
        }
    };
    let (width, height) = image::image_dimensions(&target).map_err(|error| {
        let _ = fs::remove_file(&target);
        format!("Captured video frame is not a valid image: {error}")
    })?;
    let source_revision = format!("sha256:{}", hex::encode(Sha256::digest(&bytes)));
    Ok(CapturedVideoFrame {
        path: target.to_string_lossy().into_owned(),
        source_revision,
        width,
        height,
    })
}

#[tauri::command]
pub async fn capture_video_frame(
    app: tauri::AppHandle,
    source_path: String,
    timestamp_ms: u64,
) -> Result<CapturedVideoFrame, AppError> {
    Ok((crate::foundation::blocking::run(move || {
        capture_blocking(&app, PathBuf::from(source_path), timestamp_ms)
    })
    .await)?)
}
