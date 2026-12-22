use std::{fs, io::Cursor, path::PathBuf};

use image::{ImageFormat, ImageReader};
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

fn capture_blocking(
    app: &tauri::AppHandle,
    source_path: PathBuf,
    timestamp_ms: u64,
) -> Result<CapturedVideoFrame, String> {
    let source = access::authorize_media_source(app, &source_path)?;
    let ffmpeg_bin = tools::resolve_ffmpeg(&crate::foundation::tauri_paths::TauriAppPaths(app))?
        .ok_or_else(|| "FFmpeg is required to capture a video frame".to_owned())?;
    let target = asset_directory(app)?.join(format!("video-frame-{}.png", Uuid::new_v4()));
    let outcome = (|| -> Result<CapturedVideoFrame, String> {
        let cancel = CancellationToken::new();
        ffmpeg::extract_video_frame_png(&ffmpeg_bin, &source, &target, timestamp_ms, &cancel)?;
        let bytes = fs::read(&target).map_err(|error| error.to_string())?;
        if bytes.is_empty() {
            return Err("Captured video frame is empty".to_owned());
        }
        let (width, height) = ImageReader::with_format(Cursor::new(&bytes), ImageFormat::Png)
            .into_dimensions()
            .map_err(|error| format!("Captured video frame is not a valid image: {error}"))?;
        let source_revision = format!("sha256:{}", hex::encode(Sha256::digest(&bytes)));
        Ok(CapturedVideoFrame {
            path: target.to_string_lossy().into_owned(),
            source_revision,
            width,
            height,
        })
    })();
    if outcome.is_err() {
        let _ = fs::remove_file(&target);
    }
    outcome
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
