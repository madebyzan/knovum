mod scan;
#[cfg(test)]
mod tests;

use std::{
    path::Path,
    process::{Command, Stdio},
};

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle};

use crate::foundation::{app_error::AppError, file_revision::file_hex_digest, subprocess};
use knovum_local_resources::tools;
use knovum_media::speech_jobs;

#[derive(Clone, Copy, Serialize, PartialEq, Eq, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SignalWarningKind {
    Empty,
    Silence,
    Quiet,
    Loud,
    Clipping,
    Invalid,
}

#[derive(Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SignalWarning {
    pub kind: SignalWarningKind,
    pub start_ms: u64,
    pub end_ms: u64,
}

#[derive(Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechSignalReport {
    pub scanned_duration_ms: u64,
    pub truncated: bool,
    pub warnings: Vec<SignalWarning>,
}

#[tauri::command]
pub async fn inspect_audio_signal(
    app: AppHandle,
    project_id: String,
    revision_id: String,
    job_id: String,
    on_progress: Channel<u64>,
) -> Result<SpeechSignalReport, AppError> {
    let (cancellation, _lease) = speech_jobs::acquire(&job_id)?;
    let (source, sha256) = crate::spaces::voice_library::authorize_speech_output_asset(
        &app,
        &project_id,
        &revision_id,
    )
    .await?;
    let ffmpeg = tools::resolve_ffmpeg(&crate::foundation::tauri_paths::TauriAppPaths(&app))?
        .ok_or("Bundled FFmpeg is unavailable")?;
    Ok(
        crate::foundation::blocking::run(move || -> Result<_, String> {
            if file_hex_digest(&source)? != sha256 {
                return Err("Speech output changed before signal inspection".into());
            }
            let report = inspect_file(&ffmpeg, &source, &cancellation, |milliseconds| {
                let _ = on_progress.send(milliseconds);
            })?;
            if file_hex_digest(&source)? != sha256 {
                return Err("Speech output changed during signal inspection".into());
            }
            Ok(report)
        })
        .await?,
    )
}

fn inspect_file(
    ffmpeg: &Path,
    source: &Path,
    cancellation: &tokio_util::sync::CancellationToken,
    mut progress: impl FnMut(u64),
) -> Result<SpeechSignalReport, String> {
    let filter = "aresample=48000,aformat=sample_fmts=dblp,asetpts=N/SR/TB,asetnsamples=n=4800:p=0,astats=metadata=1:reset=1:measure_perchannel=Number_of_NaNs+Number_of_Infs:measure_overall=Peak_level+RMS_level+Number_of_samples,ametadata=mode=print:file=-";
    let child = Command::new(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-nostdin", "-i"])
        .arg(source)
        .args([
            "-t", "7200.1", "-map", "0:a:0", "-af", filter, "-f", "null", "-",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| error.to_string())?;
    let mut scanner = scan::WindowScanner::new();
    let mut reported_windows = 0;
    let outcome = subprocess::wait_with_output(
        child,
        cancellation,
        "cancelled",
        |line| {
            scanner.read(line)?;
            if scanner.window_count() >= reported_windows + 100 {
                reported_windows = scanner.window_count();
                progress(scanner.scanned_ms());
            }
            Ok(())
        },
        |_| Ok(()),
    )?;
    if !outcome.status.success() {
        return Err(subprocess::diagnostic_error(
            &outcome.diagnostics,
            "Audio signal inspection failed",
        ));
    }
    scanner.finish()
}
