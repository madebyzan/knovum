//! Pure cloud-driven signed catalog synchronization for Providers, Models, and Desktop ACP Agents.
//!
//! Desktop ships zero hardcoded provider, model, or desktop agent catalog tables.
//! 1. On startup, loads the last verified snapshot from `<app_cache_dir>/registry/snapshot.json` if present.
//! 2. Syncs conditionally (`If-None-Match`) against `GET /v1/registry/snapshot`, verifies canonical
//!    SHA-256 + optional Ed25519 signature, writes atomically to cache, and swaps all three stores.

mod verify;

use std::{
    path::{Path, PathBuf},
    sync::{LazyLock, RwLock},
    time::Duration,
};

use serde::Serialize;

use crate::{models::spec::catalog, registry, AiRuntime};

const DEFAULT_REGISTRY_URL: &str = "https://api.knovum.app/v1/registry/snapshot";
const REGISTRY_URL_ENV: &str = "KNOVUM_REGISTRY_URL";
const REGISTRY_PUBLIC_KEY_ENV: &str = "KNOVUM_REGISTRY_PUBLIC_KEY";
const SNAPSHOT_CACHE_RELATIVE_PATH: &str = "registry/snapshot.json";
const SYNC_TIMEOUT: Duration = Duration::from_secs(5);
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
    let public_key = configured_public_key();
    match verify::parse_and_verify(&bytes, public_key.as_deref()) {
        Ok(snapshot) => Some(apply_snapshot(snapshot, RemoteRegistrySyncStatus::Updated)),
        Err(error) => {
            log::warn!("Ignoring invalid cached registry snapshot: {error}");
            None
        }
    }
}

/// Fetches the latest signed registry snapshot from Knovum Cloud using ETag conditional requests,
/// verifies it fail-closed, caches it atomically, and swaps all three catalog stores.
pub async fn sync(app: &AiRuntime) -> RemoteRegistrySyncOutcome {
    let _sync_guard = SYNC_LOCK.lock().await;
    let Some(url) = configured_registry_url() else {
        return current_outcome(RemoteRegistrySyncStatus::Disabled, None);
    };
    let parsed_url = match parse_allowed_registry_url(&url) {
        Ok(parsed) => parsed,
        Err(error) => {
            log::warn!("Remote registry sync skipped: {error}");
            return current_outcome(RemoteRegistrySyncStatus::Failed, Some(error));
        }
    };
    let client = match build_client(&parsed_url) {
        Ok(client) => client,
        Err(error) => return current_outcome(RemoteRegistrySyncStatus::Failed, Some(error)),
    };

    let (current_version, current_sha) = {
        let state = ACTIVE_STATE
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        (state.version, state.sha256.clone())
    };
    let mut request = client.get(parsed_url).timeout(SYNC_TIMEOUT);
    if let Some(sha) = current_sha.as_deref() {
        let etag = if current_version > 0 {
            format!("\"v{current_version}-{sha}\"")
        } else {
            format!("\"{sha}\"")
        };
        request = request.header(reqwest::header::IF_NONE_MATCH, etag);
    }

    let mut response = match request.send().await {
        Ok(response) => response,
        Err(error) => {
            let detail = error.without_url().to_string();
            log::debug!("Remote registry sync unreachable: {detail}");
            return current_outcome(RemoteRegistrySyncStatus::Failed, Some(detail));
        }
    };

    if response.status() == reqwest::StatusCode::NOT_MODIFIED {
        return current_outcome(RemoteRegistrySyncStatus::UpToDate, None);
    }
    if !response.status().is_success() {
        let error = format!(
            "registry server returned HTTP {}",
            response.status().as_u16()
        );
        log::warn!("Remote registry sync failed: {error}");
        return current_outcome(RemoteRegistrySyncStatus::Failed, Some(error));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_SNAPSHOT_BYTES as u64)
    {
        return current_outcome(
            RemoteRegistrySyncStatus::Failed,
            Some("registry snapshot exceeds size limit".to_owned()),
        );
    }

    let bytes = match read_bounded_bytes(&mut response, MAX_SNAPSHOT_BYTES).await {
        Ok(bytes) => bytes,
        Err(detail) => return current_outcome(RemoteRegistrySyncStatus::Failed, Some(detail)),
    };

    let public_key = configured_public_key();
    let snapshot = match verify::parse_and_verify(&bytes, public_key.as_deref()) {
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

fn configured_registry_url() -> Option<String> {
    match std::env::var(REGISTRY_URL_ENV) {
        Ok(value) => {
            let trimmed = value.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_owned())
        }
        Err(_) => Some(DEFAULT_REGISTRY_URL.to_owned()),
    }
}

fn configured_public_key() -> Option<String> {
    std::env::var(REGISTRY_PUBLIC_KEY_ENV)
        .ok()
        .or_else(|| option_env!("KNOVUM_REGISTRY_PUBLIC_KEY").map(str::to_owned))
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

fn parse_allowed_registry_url(raw: &str) -> Result<reqwest::Url, String> {
    let parsed =
        reqwest::Url::parse(raw).map_err(|error| format!("invalid registry URL: {error}"))?;
    match parsed.scheme() {
        "https" => Ok(parsed),
        "http" if crate::transport::is_loopback_url(&parsed) => Ok(parsed),
        _ => Err(
            "remote registry URL must use https:// (or localhost http:// for development)"
                .to_owned(),
        ),
    }
}

fn build_client(url: &reqwest::Url) -> Result<reqwest::Client, String> {
    let builder = if crate::transport::is_loopback_url(url) {
        reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
    } else {
        knovum_outbound_http::client::client_builder()
    };
    builder
        .timeout(SYNC_TIMEOUT)
        .build()
        .map_err(|error| error.to_string())
}

async fn read_bounded_bytes(
    response: &mut reqwest::Response,
    max_bytes: usize,
) -> Result<Vec<u8>, String> {
    let initial_cap = response
        .content_length()
        .and_then(|len| usize::try_from(len).ok())
        .map_or(0, |len| len.min(max_bytes));
    let mut buffer = Vec::with_capacity(initial_cap);
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| error.without_url().to_string())?
    {
        if buffer.len().saturating_add(chunk.len()) > max_bytes {
            return Err("registry snapshot exceeds size limit".to_owned());
        }
        buffer.extend_from_slice(&chunk);
    }
    Ok(buffer)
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
