use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
};

use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};

use super::contracts::CompanionExtensionStatus;

/// Permanent Chrome extension ID derived from `browser-extension/manifest.json`'s RSA public key.
/// Keeping this ID built-in allows the official companion extension to talk to the local bridge
/// without asking users to manually paste an extension ID into the allowlist, while still
/// requiring explicit one-time pairing for a scoped Bearer token.
pub(crate) const OFFICIAL_EXTENSION_ID: &str = "dgeinpaiaelhjmcejhlcdfndkkdhmibk";

const MANAGED_DIR_NAME: &str = "browser-extension";
const SYNC_STAMP_FILE: &str = ".knovum-sync-stamp";

#[cfg(not(debug_assertions))]
static BUNDLED_FINGERPRINT_CACHE: std::sync::OnceLock<(PathBuf, String)> =
    std::sync::OnceLock::new();

pub(crate) fn effective_extension_allowlist(user_ids: &[String]) -> Vec<String> {
    let mut merged = Vec::with_capacity(user_ids.len() + 1);
    merged.push(OFFICIAL_EXTENSION_ID.to_owned());
    for id in user_ids {
        let trimmed = id.trim();
        if trimmed.is_empty() {
            continue;
        }
        if !merged
            .iter()
            .any(|existing| existing.eq_ignore_ascii_case(trimmed))
        {
            merged.push(trimmed.to_owned());
        }
    }
    merged
}

pub(crate) fn resolve_bundled_extension_dir(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("resources").join(MANAGED_DIR_NAME));
        candidates.push(resource_dir.join(MANAGED_DIR_NAME));
    }
    #[cfg(debug_assertions)]
    {
        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        candidates.push(manifest_dir.join("resources").join(MANAGED_DIR_NAME));
        candidates.push(manifest_dir.join("..").join("browser-extension").join("dist"));
    }
    candidates
        .into_iter()
        .find(|dir| dir.join("manifest.json").is_file())
}

pub(crate) fn managed_extension_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join(MANAGED_DIR_NAME))
        .map_err(|error| error.to_string())
}

/// Synchronizes the bundled Chrome companion extension into a stable per-user directory so
/// subsequent desktop upgrades overwrite files atomically in place without changing the folder
/// path or losing the extension's `chrome.storage.local` pairing token.
pub(crate) fn sync_bundled_extension(app: &AppHandle) -> Result<CompanionExtensionStatus, String> {
    let fallback_version = app.package_info().version.to_string();
    let Some(source_dir) = resolve_bundled_extension_dir(app) else {
        return Ok(CompanionExtensionStatus {
            version: fallback_version,
            install_dir: None,
            ready: false,
        });
    };
    let dest_dir = managed_extension_dir(app)?;
    let version = sync_with_cached_fingerprint(&source_dir, &dest_dir, &fallback_version)?;
    Ok(CompanionExtensionStatus {
        version,
        install_dir: Some(dest_dir.to_string_lossy().into_owned()),
        ready: true,
    })
}

pub(crate) fn open_install_dir(app: &AppHandle) -> Result<CompanionExtensionStatus, String> {
    let status = sync_bundled_extension(app)?;
    let Some(ref dir) = status.install_dir else {
        return Err(
            "companion-extension-unavailable: bundled browser extension files are missing".into(),
        );
    };
    crate::platform_os::associated_app::open(app, Path::new(dir))?;
    Ok(status)
}

#[cfg(not(debug_assertions))]
fn sync_with_cached_fingerprint(
    source_dir: &Path,
    dest_dir: &Path,
    fallback_version: &str,
) -> Result<String, String> {
    let stamp_path = dest_dir.join(SYNC_STAMP_FILE);
    if let Some((cached_dir, cached_fingerprint)) = BUNDLED_FINGERPRINT_CACHE.get() {
        if cached_dir == source_dir
            && dest_dir.join("manifest.json").is_file()
            && fs::read_to_string(&stamp_path)
                .ok()
                .is_some_and(|existing| existing.trim() == cached_fingerprint)
        {
            return Ok(read_manifest_version(&dest_dir.join("manifest.json"))
                .unwrap_or_else(|| fallback_version.to_owned()));
        }
    }
    let (version, fingerprint) = sync_directory_in_place(source_dir, dest_dir, fallback_version)?;
    let _ = BUNDLED_FINGERPRINT_CACHE.set((source_dir.to_path_buf(), fingerprint));
    Ok(version)
}

#[cfg(debug_assertions)]
fn sync_with_cached_fingerprint(
    source_dir: &Path,
    dest_dir: &Path,
    fallback_version: &str,
) -> Result<String, String> {
    let (version, _) = sync_directory_in_place(source_dir, dest_dir, fallback_version)?;
    Ok(version)
}

pub(super) fn sync_directory_in_place(
    source_dir: &Path,
    dest_dir: &Path,
    fallback_version: &str,
) -> Result<(String, String), String> {
    let source_files = collect_relative_files(source_dir)?;
    let fingerprint = compute_tree_fingerprint(source_dir, &source_files)?;
    let stamp_path = dest_dir.join(SYNC_STAMP_FILE);

    let already_synced = dest_dir.join("manifest.json").is_file()
        && fs::read_to_string(&stamp_path)
            .ok()
            .is_some_and(|existing| existing.trim() == fingerprint);

    if !already_synced {
        fs::create_dir_all(dest_dir).map_err(|error| error.to_string())?;
        let expected: BTreeSet<PathBuf> = source_files.iter().cloned().collect();
        for rel in &source_files {
            replace_file_atomically(&source_dir.join(rel), &dest_dir.join(rel))?;
        }
        remove_obsolete_entries(dest_dir, dest_dir, &expected)?;
        write_file_atomically(&stamp_path, format!("{fingerprint}\n").as_bytes())?;
    }

    let version = read_manifest_version(&dest_dir.join("manifest.json"))
        .unwrap_or_else(|| fallback_version.to_owned());
    Ok((version, fingerprint))
}

fn replace_file_atomically(src: &Path, dst: &Path) -> Result<(), String> {
    let bytes = fs::read(src).map_err(|error| error.to_string())?;
    write_file_atomically(dst, &bytes)
}

fn write_file_atomically(dst: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let tmp = dst.with_extension(format!("knovum-sync-{}.tmp", uuid::Uuid::new_v4()));
    if let Err(error) = fs::write(&tmp, bytes) {
        let _ = fs::remove_file(&tmp);
        return Err(error.to_string());
    }
    fs::rename(&tmp, dst).map_err(|error| {
        let _ = fs::remove_file(&tmp);
        error.to_string()
    })
}

fn collect_relative_files(root: &Path) -> Result<Vec<PathBuf>, String> {
    let mut files = Vec::new();
    collect_relative_files_recursive(root, root, &mut files)?;
    files.sort();
    Ok(files)
}

fn collect_relative_files_recursive(
    root: &Path,
    current: &Path,
    out: &mut Vec<PathBuf>,
) -> Result<(), String> {
    for entry in fs::read_dir(current).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        let file_type = entry.file_type().map_err(|error| error.to_string())?;
        if file_type.is_dir() {
            collect_relative_files_recursive(root, &path, out)?;
        } else if file_type.is_file() {
            let rel = path
                .strip_prefix(root)
                .map_err(|error| error.to_string())?
                .to_path_buf();
            out.push(rel);
        }
    }
    Ok(())
}

fn compute_tree_fingerprint(root: &Path, rel_files: &[PathBuf]) -> Result<String, String> {
    let mut hasher = Sha256::new();
    for rel in rel_files {
        let normalized = rel.to_string_lossy().replace('\\', "/");
        hasher.update(normalized.as_bytes());
        hasher.update([0u8]);
        let bytes = fs::read(root.join(rel)).map_err(|error| error.to_string())?;
        hasher.update((bytes.len() as u64).to_le_bytes());
        hasher.update(&bytes);
    }
    Ok(hex::encode(hasher.finalize()))
}

fn remove_obsolete_entries(
    root: &Path,
    current: &Path,
    expected: &BTreeSet<PathBuf>,
) -> Result<(), String> {
    for entry in fs::read_dir(current).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        let rel = path
            .strip_prefix(root)
            .map_err(|error| error.to_string())?
            .to_path_buf();
        if rel == Path::new(SYNC_STAMP_FILE) {
            continue;
        }
        let file_type = entry.file_type().map_err(|error| error.to_string())?;
        if file_type.is_dir() {
            remove_obsolete_entries(root, &path, expected)?;
            if fs::read_dir(&path)
                .map_err(|error| error.to_string())?
                .next()
                .is_none()
            {
                let _ = fs::remove_dir(&path);
            }
        } else if !expected.contains(&rel) {
            let _ = fs::remove_file(&path);
        }
    }
    Ok(())
}

fn read_manifest_version(manifest_path: &Path) -> Option<String> {
    let raw = fs::read_to_string(manifest_path).ok()?;
    let parsed: serde_json::Value = serde_json::from_str(&raw).ok()?;
    parsed
        .get("version_name")
        .or_else(|| parsed.get("version"))
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}
