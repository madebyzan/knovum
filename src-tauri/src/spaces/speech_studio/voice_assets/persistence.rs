use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
};

use sha2::{Digest, Sha256};
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use crate::spaces::{assets, speech_studio::asset_publication::PublicationOwnerKind};
use knovum_inference_contracts::speech_wire::AudioFileReference;

pub(crate) struct PersistedReference {
    pub path: PathBuf,
    pub publication_id: String,
}

pub(super) fn require_source(source: &Path, expected_byte_length: u64) -> Result<PathBuf, String> {
    if expected_byte_length == 0 {
        return Err("Voice reference source is empty".into());
    }
    let source = source.canonicalize().map_err(|error| error.to_string())?;
    let metadata = fs::symlink_metadata(&source).map_err(|error| error.to_string())?;
    if !metadata.is_file()
        || metadata.file_type().is_symlink()
        || metadata.len() != expected_byte_length
    {
        return Err("stale_revision: voice reference changed before decoding".into());
    }
    Ok(source)
}

pub(super) fn hash_exact(
    path: &Path,
    expected_byte_length: u64,
    cancellation: Option<&CancellationToken>,
) -> Result<String, String> {
    let mut file = fs::File::open(path).map_err(|error| error.to_string())?;
    let mut digest = Sha256::new();
    let mut buffer = [0_u8; 1024 * 1024];
    let buffer_length = u64::try_from(buffer.len())
        .map_err(|_| "Voice reference hash buffer exceeds this platform")?;
    let mut remaining = expected_byte_length;
    while remaining > 0 {
        if cancellation.is_some_and(CancellationToken::is_cancelled) {
            return Err("cancelled".into());
        }
        let requested = usize::try_from(remaining.min(buffer_length))
            .map_err(|_| "Voice reference length exceeds this platform")?;
        let read = file
            .read(&mut buffer[..requested])
            .map_err(|error| error.to_string())?;
        if read == 0 {
            return Err("stale_revision: voice reference shrank while hashing".into());
        }
        digest.update(&buffer[..read]);
        remaining = remaining
            .checked_sub(u64::try_from(read).map_err(|_| "Voice reference read overflow")?)
            .ok_or("Voice reference length underflow")?;
    }
    let mut extra = [0_u8; 1];
    if file.read(&mut extra).map_err(|error| error.to_string())? != 0 {
        return Err("stale_revision: voice reference grew while hashing".into());
    }
    Ok(hex::encode(digest.finalize()))
}

pub(crate) async fn persist_reference(
    app: &AppHandle,
    reference: &AudioFileReference,
    profile_id: &str,
) -> Result<PersistedReference, String> {
    let path = Path::new(&reference.path);
    let source = assets::authorize_spaces_asset(app, path)?;
    let source = require_source(&source, reference.byte_length)?;
    if hash_exact(&source, reference.byte_length, None)? != reference.sha256 {
        return Err("Voice candidate reference has changed".into());
    }
    let directory = assets::asset_directory(app)?.join("voices");
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let root = assets::asset_directory(app)?
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let directory = directory
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if !directory.starts_with(&root) {
        return Err("Voice assets directory leaves managed storage".into());
    }
    let target = directory.join(format!("{profile_id}.wav"));
    let part = directory.join(format!("{profile_id}.wav.part"));
    let pool = crate::spaces::db::pool(app).await?;
    let publication_id = super::super::asset_publication::stage_unowned(
        pool,
        &crate::spaces::authorization::RunScope::Application,
        super::super::asset_publication::PendingAsset {
            owner_kind: PublicationOwnerKind::VoiceReference,
            owner_id: profile_id,
            asset_path: &target,
            part_path: Some(&part),
            sha256: &reference.sha256,
        },
    )
    .await?;
    let publication = (|| {
        copy_exact(&source, &part, reference.byte_length)?;
        if hash_exact(&source, reference.byte_length, None)? != reference.sha256
            || hash_exact(&part, reference.byte_length, None)? != reference.sha256
        {
            return Err("Voice reference digest changed while copying".into());
        }
        fs::rename(&part, &target).map_err(|error| error.to_string())?;
        Ok(target.clone())
    })();
    match publication {
        Ok(path) => Ok(PersistedReference {
            path,
            publication_id,
        }),
        Err(error) => {
            super::super::asset_publication::abandon(app, pool, &publication_id)
                .await
                .map_err(|cleanup| format!("{error}; reference cleanup failed: {cleanup}"))?;
            Err(error)
        }
    }
}

fn copy_exact(source: &Path, target: &Path, expected_byte_length: u64) -> Result<(), String> {
    let mut input = fs::File::open(source).map_err(|error| error.to_string())?;
    let mut output = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(target)
        .map_err(|error| error.to_string())?;
    let mut buffer = [0_u8; 1024 * 1024];
    let buffer_length = u64::try_from(buffer.len())
        .map_err(|_| "Voice reference copy buffer exceeds this platform")?;
    let mut remaining = expected_byte_length;
    while remaining > 0 {
        let requested = usize::try_from(remaining.min(buffer_length))
            .map_err(|_| "Voice reference length exceeds this platform")?;
        let read = input
            .read(&mut buffer[..requested])
            .map_err(|error| error.to_string())?;
        if read == 0 {
            return Err("Voice reference shrank while copying".into());
        }
        std::io::Write::write_all(&mut output, &buffer[..read])
            .map_err(|error| error.to_string())?;
        remaining = remaining
            .checked_sub(u64::try_from(read).map_err(|_| "Voice reference read overflow")?)
            .ok_or("Voice reference copy length underflow")?;
    }
    let mut extra = [0_u8; 1];
    if input.read(&mut extra).map_err(|error| error.to_string())? != 0 {
        return Err("Voice reference grew while copying".into());
    }
    std::io::Write::flush(&mut output).map_err(|error| error.to_string())?;
    output.sync_all().map_err(|error| error.to_string())
}
