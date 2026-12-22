use base64::Engine as _;
use ring::signature::{UnparsedPublicKey, ED25519};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

use knovum_external_agents::RemoteAgentSpec;

use crate::{models::spec::catalog::SnapshotModelSpec, registry::SnapshotProviderSpec};

pub const REMOTE_SNAPSHOT_SCHEMA_VERSION: u32 = 1;

/// RFC 8410 DER SPKI prefix for a 32-byte Ed25519 public key.
const ED25519_SPKI_PREFIX: &[u8] = &[
    0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
];

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifiedSnapshot {
    pub schema_version: u32,
    pub version: u64,
    pub published_at: String,
    pub min_app_version: String,
    pub sha256: String,
    #[serde(default)]
    pub key_id: Option<String>,
    #[serde(default)]
    pub signature: Option<String>,
    #[serde(default)]
    pub providers: Vec<SnapshotProviderSpec>,
    #[serde(default)]
    pub models: Vec<SnapshotModelSpec>,
    #[serde(default)]
    pub agents: Vec<RemoteAgentSpec>,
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
/// Checks `schemaVersion == 1`, verifies canonical sorted-key SHA-256 content digest, and
/// verifies Ed25519 signature whenever `public_key_b64` is configured.
pub fn parse_and_verify(
    raw_bytes: &[u8],
    public_key_b64: Option<&str>,
) -> Result<VerifiedSnapshot, String> {
    let raw_value: Value = serde_json::from_slice(raw_bytes)
        .map_err(|error| format!("invalid snapshot JSON: {error}"))?;
    let snapshot: VerifiedSnapshot = serde_json::from_value(raw_value.clone())
        .map_err(|error| format!("invalid snapshot schema: {error}"))?;

    if snapshot.schema_version != REMOTE_SNAPSHOT_SCHEMA_VERSION {
        return Err(format!(
            "unsupported registry snapshot schemaVersion: {} (expected {REMOTE_SNAPSHOT_SCHEMA_VERSION})",
            snapshot.schema_version
        ));
    }
    if snapshot.version == 0 {
        return Err("registry snapshot version must be >= 1".to_owned());
    }

    let computed_digest = compute_content_digest(&raw_value)?;
    if !computed_digest.eq_ignore_ascii_case(&snapshot.sha256) {
        return Err("registry snapshot SHA-256 digest mismatch".to_owned());
    }

    if let Some(key_b64) = public_key_b64
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let signature_b64 = snapshot
            .signature
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| "registry snapshot is missing required Ed25519 signature".to_owned())?;
        verify_ed25519_signature(&snapshot, signature_b64, key_b64)?;
    }

    Ok(snapshot)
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
    snapshot: &VerifiedSnapshot,
    signature_b64: &str,
    public_key_b64: &str,
) -> Result<(), String> {
    let raw_key = decode_ed25519_public_key(public_key_b64)?;
    let signature_bytes = decode_base64(signature_b64)
        .map_err(|error| format!("invalid Ed25519 signature base64: {error}"))?;
    let envelope = SignedEnvelope {
        key_id: snapshot.key_id.as_deref(),
        version: snapshot.version,
        min_app_version: &snapshot.min_app_version,
        published_at: &snapshot.published_at,
        sha256: &snapshot.sha256,
    };
    let payload = serde_json::to_vec(&envelope)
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
