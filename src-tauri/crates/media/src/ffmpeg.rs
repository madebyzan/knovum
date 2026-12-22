use knovum_foundation::subprocess;
use std::{
    path::Path,
    process::{Command, Stdio},
};
use tokio_util::sync::CancellationToken;

pub fn run(
    command: &mut Command,
    cancellation: &CancellationToken,
    message: &str,
) -> Result<(), String> {
    command.stdout(Stdio::null()).stderr(Stdio::piped());
    let managed = subprocess::spawn_managed(command)
        .map_err(|error| format!("Failed to start FFmpeg: {error}"))?;
    let outcome =
        subprocess::wait_managed_with_stderr(managed, cancellation, "cancelled", |_| Ok(()))?;
    if outcome.status.success() {
        Ok(())
    } else {
        Err(subprocess::diagnostic_error(&outcome.diagnostics, message))
    }
}

pub fn duration_us(
    ffmpeg: &Path,
    source: &Path,
    stream: &str,
    cancellation: &CancellationToken,
) -> Result<u64, String> {
    let mut maximum_us = 0_u64;
    let mut command = Command::new(ffmpeg);
    command
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-progress",
            "pipe:1",
            "-nostats",
            "-i",
        ])
        .arg(source)
        .args(["-map", stream, "-c", "copy", "-f", "null", "-"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let managed = subprocess::spawn_managed(&mut command)
        .map_err(|error| format!("Failed to start FFmpeg media verification: {error}"))?;
    let outcome = subprocess::wait_managed_with_output(
        managed,
        cancellation,
        "cancelled",
        |line| {
            if let Some(value) = line
                .strip_prefix("out_time_us=")
                .and_then(|value| value.parse().ok())
            {
                maximum_us = maximum_us.max(value);
            }
            Ok(())
        },
        |_| Ok(()),
    )?;
    if !outcome.status.success() || maximum_us == 0 {
        return Err(subprocess::diagnostic_error(
            &outcome.diagnostics,
            "FFmpeg could not verify media duration",
        ));
    }
    Ok(maximum_us)
}

/// Whether `source` carries an audio stream that decodes. A source without one is an answer, not
/// a failure; anything else FFmpeg reports is. `cancelled` is the error a cancellation reports.
pub fn has_audio(
    ffmpeg: &Path,
    source: &Path,
    cancellation: &CancellationToken,
    cancelled: &str,
) -> Result<bool, String> {
    let mut command = Command::new(ffmpeg);
    command
        .args(["-nostdin", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(source)
        .args([
            "-map",
            "0:a:0?",
            "-vn",
            "-sn",
            "-dn",
            "-frames:a",
            "1",
            "-f",
            "framemd5",
            "-",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let managed = subprocess::spawn_managed(&mut command)
        .map_err(|error| format!("Unable to inspect media audio: {error}"))?;
    let exit = subprocess::wait_managed_with_stderr(managed, cancellation, cancelled, |_| Ok(()))?;
    if exit.status.success() {
        return Ok(true);
    }
    let error = subprocess::diagnostic_error(&exit.diagnostics, "Unable to inspect media audio");
    if error.contains("does not contain any stream") {
        Ok(false)
    } else {
        Err(error)
    }
}

/// The codec of `source`'s first video stream, as FFmpeg names it (`h264`, `hevc`, `prores`…),
/// read from the stream summary FFmpeg prints for its input.
pub fn video_codec(
    ffmpeg: &Path,
    source: &Path,
    cancellation: &CancellationToken,
) -> Result<String, String> {
    let mut codec = None;
    let mut command = Command::new(ffmpeg);
    command
        .args(["-nostdin", "-hide_banner", "-loglevel", "info", "-i"])
        .arg(source)
        .args([
            "-map",
            "0:v:0",
            "-c",
            "copy",
            "-frames:v",
            "0",
            "-f",
            "null",
            "-",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let managed = subprocess::spawn_managed(&mut command)
        .map_err(|error| format!("Unable to inspect media video: {error}"))?;
    let exit = subprocess::wait_managed_with_stderr(managed, cancellation, "cancelled", |line| {
        if codec.is_none() {
            codec = stream_codec(line, "Video");
        }
        Ok(())
    })?;
    if !exit.status.success() {
        return Err(subprocess::diagnostic_error(
            &exit.diagnostics,
            "Unable to inspect media video",
        ));
    }
    codec.ok_or_else(|| "Media has no video stream".into())
}

/// The codec named by an FFmpeg input summary line for a stream of `kind`, such as
/// `  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p…`.
fn stream_codec(line: &str, kind: &str) -> Option<String> {
    let line = line.trim_start();
    if !line.starts_with("Stream #0:") {
        return None;
    }
    let (_, description) = line.split_once(&format!(": {kind}: "))?;
    let codec = description
        .split(|character: char| character.is_whitespace() || character == ',')
        .next()?;
    (!codec.is_empty()).then(|| codec.to_owned())
}

pub const fn platform_h264_encoder() -> Result<&'static str, &'static str> {
    #[cfg(target_os = "macos")]
    return Ok("h264_videotoolbox");
    #[cfg(target_os = "windows")]
    return Ok("h264_mf");
    #[cfg(target_os = "linux")]
    return Ok("libx264");
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    Err("Video rendering is supported only on macOS, Windows, and Linux")
}

fn run_frame_extract(
    ffmpeg: &Path,
    source: &Path,
    target: &Path,
    seek_flag: &str,
    seek_value: &str,
    cancellation: &CancellationToken,
) -> Result<(), String> {
    let mut command = Command::new(ffmpeg);
    command
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-y",
            seek_flag,
            seek_value,
            "-i",
        ])
        .arg(source)
        .args(["-frames:v", "1", "-f", "image2", "-vcodec", "png"])
        .arg(target);
    run(&mut command, cancellation, "Unable to extract video frame")
}

/// Extracts a single full-resolution PNG frame at `timestamp_ms`, falling back to the final
/// 100 ms when the requested timestamp sits past the last decodable keyframe.
pub fn extract_video_frame_png(
    ffmpeg: &Path,
    source: &Path,
    target: &Path,
    timestamp_ms: u64,
    cancellation: &CancellationToken,
) -> Result<(), String> {
    let seek_seconds = format!("{:.3}", timestamp_ms as f64 / 1000.0);
    run_frame_extract(ffmpeg, source, target, "-ss", &seek_seconds, cancellation)?;
    if target.metadata().map(|meta| meta.len()).unwrap_or(0) > 0 {
        return Ok(());
    }
    run_frame_extract(ffmpeg, source, target, "-sseof", "-0.1", cancellation)
}

#[cfg(test)]
#[path = "tests/ffmpeg.rs"]
mod tests;
