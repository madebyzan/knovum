use std::{fs, path::Path};

use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use crate::spaces::assets;
use knovum_inference_contracts::speech_wire::{
    voice_reference_sample_bounds, AudioFileReference, DESIGNED_VOICE_REFERENCE_MIN_DURATION_MS,
    MOSS_NANO_MAX_REFERENCE_DURATION_MS, VOICE_REFERENCE_MIN_DURATION_MS,
    VOICE_REFERENCE_SAMPLE_RATE, VOXCPM2_MAX_REFERENCE_DURATION_MS,
};
use knovum_local_resources::tools;

mod conversion;
mod persistence;
mod reclamation;

pub(crate) use persistence::persist_reference;
use persistence::{hash_exact, require_source};
pub(crate) use reclamation::reclaim_unreferenced;

pub(super) fn prepare_reference(
    app: &AppHandle,
    source: &Path,
    output: &Path,
    expected_byte_length: u64,
    cancellation: &CancellationToken,
) -> Result<AudioFileReference, String> {
    let source = assets::authorize_spaces_asset(app, source)?;
    decode_reference(
        app,
        &source,
        output,
        expected_byte_length,
        cancellation,
        None,
        (
            DESIGNED_VOICE_REFERENCE_MIN_DURATION_MS,
            VOXCPM2_MAX_REFERENCE_DURATION_MS,
        ),
    )
    .map(|(_, audio)| audio)
}

pub(crate) fn prepare_reference_clip(
    app: &AppHandle,
    source: &Path,
    output: &Path,
    expected_byte_length: u64,
    cancellation: &CancellationToken,
    interval: (u64, u64),
) -> Result<(String, AudioFileReference), String> {
    prepare_reference_clip_with_bounds(
        app,
        source,
        output,
        expected_byte_length,
        cancellation,
        interval,
        (
            VOICE_REFERENCE_MIN_DURATION_MS,
            MOSS_NANO_MAX_REFERENCE_DURATION_MS,
        ),
    )
}

pub(super) fn prepare_reference_clip_with_bounds(
    app: &AppHandle,
    source: &Path,
    output: &Path,
    expected_byte_length: u64,
    cancellation: &CancellationToken,
    interval: (u64, u64),
    duration_bounds_ms: (u64, u64),
) -> Result<(String, AudioFileReference), String> {
    let (min_ms, max_ms) = duration_bounds_ms;
    if interval.1 <= interval.0 || !(min_ms..=max_ms).contains(&(interval.1 - interval.0)) {
        return Err(format!(
            "Reference selection must contain {}–{} seconds",
            min_ms / 1_000,
            max_ms / 1_000
        ));
    }
    let source = assets::authorize_media_source(app, source)?;
    decode_reference(
        app,
        &source,
        output,
        expected_byte_length,
        cancellation,
        Some(interval),
        duration_bounds_ms,
    )
}

/// A recording Knovum produced itself (an isolated voice), brought to the reference format in full.
pub(super) fn conform_reference(
    app: &AppHandle,
    source: &Path,
    output: &Path,
    cancellation: &CancellationToken,
    duration_bounds_ms: (u64, u64),
) -> Result<AudioFileReference, String> {
    let length = fs::metadata(source)
        .map_err(|error| error.to_string())?
        .len();
    decode_reference(
        app,
        source,
        output,
        length,
        cancellation,
        None,
        duration_bounds_ms,
    )
    .map(|(_, audio)| audio)
}

fn decode_reference(
    app: &AppHandle,
    source: &Path,
    output: &Path,
    expected_byte_length: u64,
    cancellation: &CancellationToken,
    selection: Option<(u64, u64)>,
    duration_bounds_ms: (u64, u64),
) -> Result<(String, AudioFileReference), String> {
    let interval = selection.unwrap_or((0, duration_bounds_ms.1));
    let source = require_source(source, expected_byte_length)?;
    authorize_managed_output(app, output)?;
    let digest = hash_exact(&source, expected_byte_length, Some(cancellation))?;
    let ffmpeg = tools::resolve_ffmpeg(&crate::foundation::tauri_paths::TauriAppPaths(app))?
        .ok_or("The bundled FFmpeg tool is unavailable")?;
    let parent = output
        .parent()
        .ok_or("Voice reference output has no parent directory")?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    if output.exists() {
        return Err("Voice reference output path is already occupied".into());
    }
    let publication = (|| {
        conversion::convert(&ffmpeg, &source, output, cancellation, interval)?;
        if hash_exact(&source, expected_byte_length, Some(cancellation))? != digest {
            return Err("Reference source changed while decoding".into());
        }
        let metadata =
            reference_metadata_with_bounds(output, duration_bounds_ms.0, duration_bounds_ms.1)?;
        if let Some(interval) = selection {
            conversion::verify_duration(output, interval)?;
        }
        Ok((format!("sha256:{digest}"), metadata))
    })();
    if publication.is_err() && output.exists() {
        fs::remove_file(output).map_err(|error| error.to_string())?;
    }
    publication
}

fn authorize_managed_output(app: &AppHandle, output: &Path) -> Result<(), String> {
    if !output.is_absolute()
        || output.components().any(|component| {
            matches!(
                component,
                std::path::Component::ParentDir | std::path::Component::CurDir
            )
        })
    {
        return Err("Voice reference output path is invalid".into());
    }
    let root =
        dunce::canonicalize(assets::asset_directory(app)?).map_err(|error| error.to_string())?;
    let parent = dunce::canonicalize(
        output
            .parent()
            .ok_or("Voice reference output has no parent directory")?,
    )
    .map_err(|error| error.to_string())?;
    if parent == root || !parent.starts_with(&root) {
        return Err("Voice reference output leaves managed storage".into());
    }
    Ok(())
}

#[cfg(test)]
pub(super) fn reference_metadata(path: &Path) -> Result<AudioFileReference, String> {
    reference_metadata_with_bounds(
        path,
        VOICE_REFERENCE_MIN_DURATION_MS,
        MOSS_NANO_MAX_REFERENCE_DURATION_MS,
    )
}

pub(super) fn reference_metadata_with_bounds(
    path: &Path,
    min_duration_ms: u64,
    max_duration_ms: u64,
) -> Result<AudioFileReference, String> {
    let reader = hound::WavReader::open(path).map_err(|error| error.to_string())?;
    let spec = reader.spec();
    let (min_samples, max_samples) =
        voice_reference_sample_bounds(min_duration_ms, max_duration_ms);
    if spec.channels != 1
        || spec.sample_rate != VOICE_REFERENCE_SAMPLE_RATE
        || spec.bits_per_sample != 16
        || spec.sample_format != hound::SampleFormat::Int
        || !(min_samples..=max_samples).contains(&reader.duration())
    {
        return Err(format!(
            "Voice reference must contain {}–{} seconds of mono PCM16 audio at 16 kHz",
            min_duration_ms / 1_000,
            max_duration_ms / 1_000
        ));
    }
    let byte_length = fs::metadata(path).map_err(|error| error.to_string())?.len();
    Ok(AudioFileReference {
        path: path.to_string_lossy().into_owned(),
        media_type: "audio/wav".into(),
        byte_length,
        sha256: hash_exact(path, byte_length, None)?,
        sample_rate: VOICE_REFERENCE_SAMPLE_RATE,
        channels: 1,
        sample_format: "pcm_s16le".into(),
    })
}
