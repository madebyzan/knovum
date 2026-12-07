use std::io::{Read, Write};

use sha2::{Digest, Sha256};

pub(in crate::spaces::speech_studio::voice_candidates) fn validate_source_metadata(
    metadata: &std::fs::Metadata,
) -> Result<(), String> {
    if !metadata.is_file() || metadata.file_type().is_symlink() {
        return Err("Voice reference must be a regular media file".into());
    }
    if metadata.len() == 0 {
        return Err("Voice reference source is empty".into());
    }
    Ok(())
}

pub(in crate::spaces::speech_studio::voice_candidates) fn copy(
    source: &std::path::Path,
    target: &std::path::Path,
    expected_byte_length: u64,
    revision: &str,
) -> Result<(), String> {
    let mut input = std::fs::File::open(source).map_err(|error| error.to_string())?;
    let mut output = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(target)
        .map_err(|error| error.to_string())?;
    let mut buffer = vec![0_u8; 1024 * 1024];
    let buffer_length = u64::try_from(buffer.len())
        .map_err(|_| "Voice reference copy buffer exceeds this platform")?;
    let mut digest = Sha256::new();
    let mut remaining = expected_byte_length;
    while remaining > 0 {
        let requested = usize::try_from(remaining.min(buffer_length))
            .map_err(|_| "Voice reference snapshot length exceeds this platform")?;
        let read = input
            .read(&mut buffer[..requested])
            .map_err(|error| error.to_string())?;
        if read == 0 {
            return Err("stale_revision: voice reference shrank while it was copied".into());
        }
        output
            .write_all(&buffer[..read])
            .map_err(|error| error.to_string())?;
        digest.update(&buffer[..read]);
        remaining = remaining
            .checked_sub(u64::try_from(read).map_err(|_| "Voice reference read length overflow")?)
            .ok_or("Voice reference snapshot length underflow")?;
    }
    let mut extra = [0_u8; 1];
    if input.read(&mut extra).map_err(|error| error.to_string())? != 0 {
        return Err("stale_revision: voice reference grew while it was copied".into());
    }
    if format!("sha256:{}", hex::encode(digest.finalize())) != revision {
        return Err("stale_revision: voice reference changed while it was copied".into());
    }
    output.sync_all().map_err(|error| error.to_string())?;
    verify_exact_revision(target, expected_byte_length, revision)
}

fn verify_exact_revision(
    path: &std::path::Path,
    expected_byte_length: u64,
    expected_revision: &str,
) -> Result<(), String> {
    let mut file = std::fs::File::open(path).map_err(|error| error.to_string())?;
    let mut digest = Sha256::new();
    let mut buffer = vec![0_u8; 1024 * 1024];
    let buffer_length = u64::try_from(buffer.len())
        .map_err(|_| "Voice reference verification buffer exceeds this platform")?;
    let mut remaining = expected_byte_length;
    while remaining > 0 {
        let requested = usize::try_from(remaining.min(buffer_length))
            .map_err(|_| "Voice reference verification length exceeds this platform")?;
        let read = file
            .read(&mut buffer[..requested])
            .map_err(|error| error.to_string())?;
        if read == 0 {
            return Err("Voice reference snapshot is shorter than its frozen length".into());
        }
        digest.update(&buffer[..read]);
        remaining = remaining
            .checked_sub(u64::try_from(read).map_err(|_| "Voice reference read length overflow")?)
            .ok_or("Voice reference verification length underflow")?;
    }
    let mut extra = [0_u8; 1];
    if file.read(&mut extra).map_err(|error| error.to_string())? != 0 {
        return Err("Voice reference snapshot exceeds its frozen length".into());
    }
    if format!("sha256:{}", hex::encode(digest.finalize())) != expected_revision {
        return Err("Voice reference snapshot digest differs from its source".into());
    }
    Ok(())
}

pub(in crate::spaces::speech_studio::voice_candidates) fn remove_managed_snapshot<
    R: tauri::Runtime,
>(
    app: &tauri::AppHandle<R>,
    run_id: &str,
    asset_path: &str,
) -> Result<(), String> {
    super::super::require_uuid(run_id, "Voice candidate Run identity")?;
    let expected = crate::spaces::assets::asset_directory(app)?
        .join("speech")
        .join("voice-candidate-inputs")
        .join(format!("{run_id}.input"));
    let path = std::path::Path::new(asset_path);
    if path != expected {
        return Err("Voice candidate source snapshot path is not owned by its Run".into());
    }
    let metadata = match std::fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.to_string()),
    };
    if !metadata.is_file() || metadata.file_type().is_symlink() {
        return Err("Voice candidate source snapshot is not a managed regular file".into());
    }
    let authorized = crate::spaces::assets::authorize_spaces_asset(app, path)?;
    let expected = expected.canonicalize().map_err(|error| error.to_string())?;
    if authorized != expected {
        return Err("Voice candidate source snapshot resolved outside its owned path".into());
    }
    std::fs::remove_file(authorized).map_err(|error| error.to_string())
}
