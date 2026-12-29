//! Pure cloud-driven signed catalog synchronization for Providers, Models, and Desktop ACP Agents.
//!
//! Desktop ships zero hardcoded provider, model, or desktop agent catalog tables.
//! 1. On startup, loads the last verified snapshot from `<app_cache_dir>/registry/snapshot.json` if present.
//! 2. Syncs conditionally (`If-None-Match`) against the R2 CDN (`assets.knovum.app/registry/snapshot.json`)
//!    with automatic fallback to `GET /v1/registry/snapshot`, verifies canonical SHA-256 + optional
//!    Ed25519 signature, writes atomically to cache, and swaps all three stores.

mod fetch;
mod verify;

use std::{
    path::{Path, PathBuf},
    sync::{LazyLock, RwLock},
};

use serde::Serialize;

use crate::{models::spec::catalog, registry, AiRuntime};

const SNAPSHOT_CACHE_RELATIVE_PATH: &str = "registry/snapshot.json";
const MAX_SNAPSHOT_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum RemoteRegistrySyncStatus {
    Updated,
    UpToDate,
    Disabled,
    Failed,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct RemoteRegistrySyncOutcome {
    pub status: RemoteRegistrySyncStatus,
    pub version: u64,
    pub provider_count: u32,
    pub model_count: u32,
    pub agent_count: u32,
    #[ts(optional)]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Clone, Debug, Default)]
struct ActiveState {
    sha256: Option<String>,
    version: u64,
    provider_count: u32,
    model_count: u32,
    agent_count: u32,
}

static ACTIVE_STATE: LazyLock<RwLock<ActiveState>> =
    LazyLock::new(|| RwLock::new(ActiveState::default()));
static SYNC_LOCK: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

/// Loads the last verified registry snapshot from disk cache if present. Never performs network I/O.
pub fn load_cached(app: &AiRuntime) -> Option<RemoteRegistrySyncOutcome> {
    let path = cache_path(app).ok()?;
    let bytes = std::fs::read(&path).ok()?;
    if bytes.len() > MAX_SNAPSHOT_BYTES {
        log::warn!(
            "Ignoring oversized cached registry snapshot at {}",
            path.display()
        );
        return None;
    }
    let public_key = knovum_foundation::cloud::registry_public_key();
    match verify::parse_and_verify(&bytes, public_key) {
        Ok(snapshot) => Some(apply_snapshot(snapshot, RemoteRegistrySyncStatus::Updated)),
        Err(error) => {
            log::warn!("Ignoring invalid cached registry snapshot: {error}");
            None
        }
    }
}

/// Fetches the latest signed registry snapshot from Knovum Cloud (R2 CDN primary with API fallback)
/// using ETag conditional requests, verifies it fail-closed, caches it atomically, and swaps all
/// three catalog stores.
pub async fn sync(app: &AiRuntime) -> RemoteRegistrySyncOutcome {
    let _sync_guard = SYNC_LOCK.lock().await;
    let urls = fetch::configured_registry_urls();
    if urls.is_empty() {
        return current_outcome(RemoteRegistrySyncStatus::Disabled, None);
    }

    let (current_version, current_sha) = {
        let state = ACTIVE_STATE
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        (state.version, state.sha256.clone())
    };
    let etag = current_sha.as_deref().map(|sha| {
        if current_version > 0 {
            format!("\"v{current_version}-{sha}\"")
        } else {
            format!("\"{sha}\"")
        }
    });

    let bytes = match fetch::fetch_registry_bytes(&urls, etag.as_deref(), MAX_SNAPSHOT_BYTES).await
    {
        Ok(Some(bytes)) => bytes,
        Ok(None) => return current_outcome(RemoteRegistrySyncStatus::UpToDate, None),
        Err(detail) => {
            log::debug!("Remote registry sync failed: {detail}");
            return current_outcome(RemoteRegistrySyncStatus::Failed, Some(detail));
        }
    };

    let public_key = knovum_foundation::cloud::registry_public_key();
    let snapshot = match verify::parse_and_verify(&bytes, public_key) {
        Ok(snapshot) => snapshot,
        Err(error) => {
            log::warn!("Rejected remote registry snapshot: {error}");
            return current_outcome(RemoteRegistrySyncStatus::Failed, Some(error));
        }
    };

    let (active_version, active_sha) = {
        let state = ACTIVE_STATE
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        (state.version, state.sha256.clone())
    };
    if active_version > 0 && snapshot.version < active_version {
        let error = format!(
            "rejected registry snapshot downgrade: v{} < active v{active_version}",
            snapshot.version
        );
        log::warn!("{error}");
        return current_outcome(RemoteRegistrySyncStatus::Failed, Some(error));
    }
    if active_version > 0
        && snapshot.version == active_version
        && active_sha
            .as_deref()
            .is_some_and(|sha| !sha.eq_ignore_ascii_case(&snapshot.sha256))
    {
        let error = format!(
            "rejected registry snapshot substitution at v{active_version}: sha256 mismatch"
        );
        log::warn!("{error}");
        return current_outcome(RemoteRegistrySyncStatus::Failed, Some(error));
    }

    if let Ok(path) = cache_path(app) {
        if let Err(error) = write_cache_atomic(&path, &bytes).await {
            log::warn!("Could not persist remote registry cache: {error}");
        }
    }

    let outcome = apply_snapshot(snapshot, RemoteRegistrySyncStatus::Updated);
    log::info!(
        "Applied remote registry v{} ({} providers, {} models, {} agents)",
        outcome.version,
        outcome.provider_count,
        outcome.model_count,
        outcome.agent_count
    );
    outcome
}

fn apply_snapshot(
    snapshot: verify::VerifiedSnapshot,
    status: RemoteRegistrySyncStatus,
) -> RemoteRegistrySyncOutcome {
    let provider_count = registry::apply_snapshot_providers(snapshot.providers) as u32;
    let model_count = catalog::apply_snapshot_models(snapshot.models) as u32;
    let agent_count = knovum_external_agents::apply_snapshot_agents(snapshot.agents) as u32;
    let mut state = ACTIVE_STATE
        .write()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    state.sha256 = Some(snapshot.sha256);
    state.version = snapshot.version;
    state.provider_count = provider_count;
    state.model_count = model_count;
    state.agent_count = agent_count;
    RemoteRegistrySyncOutcome {
        status,
        version: snapshot.version,
        provider_count,
        model_count,
        agent_count,
        error: None,
    }
}

fn current_outcome(
    status: RemoteRegistrySyncStatus,
    error: Option<String>,
) -> RemoteRegistrySyncOutcome {
    let state = ACTIVE_STATE
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    RemoteRegistrySyncOutcome {
        status,
        version: state.version,
        provider_count: state.provider_count,
        model_count: state.model_count,
        agent_count: state.agent_count,
        error,
    }
}

fn cache_path(app: &AiRuntime) -> Result<PathBuf, String> {
    Ok(app
        .paths()
        .app_cache_dir()?
        .join(SNAPSHOT_CACHE_RELATIVE_PATH))
}

async fn write_cache_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }
    let part = path.with_extension(format!("json.{}.part", uuid::Uuid::new_v4()));
    tokio::fs::write(&part, bytes)
        .await
        .map_err(|error| error.to_string())?;
    tokio::fs::rename(&part, path)
        .await
        .map_err(|error| error.to_string())
}

#[cfg(test)]
pub(crate) static CATALOG_TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg(test)]
#[path = "tests/mod.rs"]
mod tests;
