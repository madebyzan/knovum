use base64::Engine as _;
use ring::signature::{UnparsedPublicKey, ED25519};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

use knovum_external_agents::RemoteAgentSpec;

use crate::{models::spec::catalog::SnapshotModelSpec, registry::SnapshotProviderSpec};

pub const REMOTE_SNAPSHOT_SCHEMA_VERSION: u32 = 1;
const CURRENT_APP_VERSION: &str = env!("CARGO_PKG_VERSION");

/// RFC 8410 DER SPKI prefix for a 32-byte Ed25519 public key.
const ED25519_SPKI_PREFIX: &[u8] = &[
    0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
];

#[derive(Clone, Debug)]
pub struct VerifiedSnapshot {
    pub version: u64,
    pub sha256: String,
    #[cfg(test)]
    pub key_id: Option<String>,
    pub providers: Vec<SnapshotProviderSpec>,
    pub models: Vec<SnapshotModelSpec>,
    pub agents: Vec<RemoteAgentSpec>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawSnapshotEnvelope {
    schema_version: u32,
    version: u64,
    published_at: String,
    min_app_version: String,
    sha256: String,
    #[serde(default)]
    key_id: Option<String>,
    #[serde(default)]
    signature: Option<String>,
    #[serde(default)]
    providers: Vec<Value>,
    #[serde(default)]
    models: Vec<Value>,
    #[serde(default)]
    agents: Vec<Value>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SignedEnvelope<'a> {
    key_id: Option<&'a str>,
    version: u64,
    min_app_version: &'a str,
    published_at: &'a str,
    sha256: &'a str,
}

/// Parses and cryptographically verifies a raw Knovum Cloud registry snapshot JSON payload.
/// Enforces `schemaVersion == 1`, `version >= 1`, `CARGO_PKG_VERSION >= minAppVersion`,
/// canonical sorted-key SHA-256 content digest, and Ed25519 signature when configured.
/// Entries speaking an unrecognized future wire protocol are skipped individually after
/// whole-payload verification so one new protocol never bricks updates for existing entries.
pub fn verify_snapshot(
    raw_bytes: &[u8],
    public_key_b64: Option<&str>,
) -> Result<VerifiedSnapshot, String> {
    verify_snapshot_for_version(raw_bytes, public_key_b64, CURRENT_APP_VERSION)
}

pub(super) fn verify_snapshot_for_version(
    raw_bytes: &[u8],
    public_key_b64: Option<&str>,
    current_app_version: &str,
) -> Result<VerifiedSnapshot, String> {
    let raw_value: Value = serde_json::from_slice(raw_bytes)
        .map_err(|error| format!("invalid snapshot JSON: {error}"))?;
    let envelope: RawSnapshotEnvelope = serde_json::from_value(raw_value.clone())
        .map_err(|error| format!("invalid snapshot envelope: {error}"))?;

    if envelope.schema_version != REMOTE_SNAPSHOT_SCHEMA_VERSION {
        return Err(format!(
            "unsupported registry snapshot schemaVersion: {} (expected {REMOTE_SNAPSHOT_SCHEMA_VERSION})",
            envelope.schema_version
        ));
    }
    if envelope.version == 0 {
        return Err("registry snapshot version must be >= 1".to_owned());
    }
    if !semver_at_least(current_app_version, &envelope.min_app_version)? {
        return Err(format!(
            "registry snapshot requires app version >= {}, current is {current_app_version}",
            envelope.min_app_version
        ));
    }

    let computed_digest = compute_content_digest(&raw_value)?;
    if !computed_digest.eq_ignore_ascii_case(&envelope.sha256) {
        return Err("registry snapshot SHA-256 digest mismatch".to_owned());
    }

    if let Some(key_b64) = public_key_b64
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let signature_b64 = envelope
            .signature
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| "registry snapshot is missing required Ed25519 signature".to_owned())?;
        verify_ed25519_signature(&envelope, signature_b64, key_b64)?;
    } else {
        #[cfg(not(debug_assertions))]
        {
            return Err(
                "registry snapshot Ed25519 public key is required in release builds".to_owned(),
            );
        }
        #[cfg(debug_assertions)]
        {
            log::warn!(
                "Skipping remote registry Ed25519 signature verification (no public key configured in debug build)"
            );
        }
    }

    Ok(VerifiedSnapshot {
        version: envelope.version,
        sha256: envelope.sha256,
        #[cfg(test)]
        key_id: envelope.key_id,
        providers: parse_entries("provider", envelope.providers),
        models: parse_entries("model", envelope.models),
        agents: parse_entries("agent", envelope.agents),
    })
}

fn parse_entries<T: DeserializeOwned>(label: &str, items: Vec<Value>) -> Vec<T> {
    let mut parsed = Vec::with_capacity(items.len());
    for item in items {
        match serde_json::from_value::<T>(item) {
            Ok(entry) => parsed.push(entry),
            Err(error) => {
                log::warn!("Skipping unsupported registry snapshot {label} entry: {error}");
            }
        }
    }
    parsed
}

fn semver_at_least(current: &str, minimum: &str) -> Result<bool, String> {
    let parse = |raw: &str| -> Result<(u64, u64, u64), String> {
        let core = raw
            .trim()
            .trim_start_matches('v')
            .split(['-', '+'])
            .next()
            .unwrap_or("");
        let mut parts = core.split('.');
        let major = parts
            .next()
            .and_then(|part| part.parse::<u64>().ok())
            .ok_or_else(|| format!("invalid semver version: {raw}"))?;
        let minor = parts
            .next()
            .and_then(|part| part.parse::<u64>().ok())
            .ok_or_else(|| format!("invalid semver version: {raw}"))?;
        let patch = parts
            .next()
            .and_then(|part| part.parse::<u64>().ok())
            .unwrap_or(0);
        if parts.next().is_some() {
            return Err(format!("invalid semver version: {raw}"));
        }
        Ok((major, minor, patch))
    };
    Ok(parse(current)? >= parse(minimum)?)
}

/// Computes the canonical sorted-key SHA-256 hex digest over `{ providers, models, agents }`
/// with `updatedAt` stripped from each item, matching `knovum-cloud`'s `buildContentDigest`.
pub(super) fn compute_content_digest(raw_snapshot: &Value) -> Result<String, String> {
    let obj = raw_snapshot
        .as_object()
        .ok_or_else(|| "snapshot root must be a JSON object".to_owned())?;
    let strip_updated_at = |key: &str| -> Result<Value, String> {
        let items = obj
            .get(key)
            .and_then(Value::as_array)
            .ok_or_else(|| format!("snapshot field '{key}' must be an array"))?;
        let cleaned = items
            .iter()
            .map(|item| {
                let mut cloned = item.clone();
                if let Some(map) = cloned.as_object_mut() {
                    map.remove("updatedAt");
                }
                canonicalize_value(cloned)
            })
            .collect();
        Ok(Value::Array(cleaned))
    };

    let mut payload = Map::new();
    payload.insert("agents".to_owned(), strip_updated_at("agents")?);
    payload.insert("models".to_owned(), strip_updated_at("models")?);
    payload.insert("providers".to_owned(), strip_updated_at("providers")?);
    let canonical = serde_json::to_string(&Value::Object(payload))
        .map_err(|error| format!("failed to serialize canonical snapshot: {error}"))?;
    let digest = Sha256::digest(canonical.as_bytes());
    Ok(hex::encode(digest))
}

fn canonicalize_value(value: Value) -> Value {
    match value {
        Value::Array(items) => Value::Array(items.into_iter().map(canonicalize_value).collect()),
        Value::Object(map) => {
            let mut entries: Vec<(String, Value)> = map.into_iter().collect();
            entries.sort_by(|(left, _), (right, _)| left.cmp(right));
            let mut sorted = Map::with_capacity(entries.len());
            for (key, item) in entries {
                sorted.insert(key, canonicalize_value(item));
            }
            Value::Object(sorted)
        }
        other => other,
    }
}

fn verify_ed25519_signature(
    envelope: &RawSnapshotEnvelope,
    signature_b64: &str,
    public_key_b64: &str,
) -> Result<(), String> {
    let raw_key = decode_ed25519_public_key(public_key_b64)?;
    let signature_bytes = decode_base64(signature_b64)
        .map_err(|error| format!("invalid Ed25519 signature base64: {error}"))?;
    let signed = SignedEnvelope {
        key_id: envelope.key_id.as_deref(),
        version: envelope.version,
        min_app_version: &envelope.min_app_version,
        published_at: &envelope.published_at,
        sha256: &envelope.sha256,
    };
    let payload = serde_json::to_vec(&signed)
        .map_err(|error| format!("failed to serialize signed envelope: {error}"))?;
    UnparsedPublicKey::new(&ED25519, &raw_key)
        .verify(&payload, &signature_bytes)
        .map_err(|_| "registry snapshot Ed25519 signature verification failed".to_owned())
}

fn decode_ed25519_public_key(input: &str) -> Result<Vec<u8>, String> {
    let bytes = decode_base64(input)
        .map_err(|error| format!("invalid Ed25519 public key base64: {error}"))?;
    if bytes.len() == 32 {
        return Ok(bytes);
    }
    if bytes.len() == ED25519_SPKI_PREFIX.len() + 32 && bytes.starts_with(ED25519_SPKI_PREFIX) {
        return Ok(bytes[ED25519_SPKI_PREFIX.len()..].to_vec());
    }
    Err(format!(
        "unsupported Ed25519 public key length: {} bytes (expected 32-byte raw or 44-byte SPKI)",
        bytes.len()
    ))
}

fn decode_base64(input: &str) -> Result<Vec<u8>, base64::DecodeError> {
    let stripped: String = input
        .lines()
        .filter(|line| !line.trim().starts_with("-----"))
        .flat_map(str::split_whitespace)
        .collect();
    base64::engine::general_purpose::STANDARD.decode(stripped)
}
