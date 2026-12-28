use base64::Engine as _;
use ring::signature::{Ed25519KeyPair, KeyPair};
use serde_json::json;

use super::{
    apply_snapshot,
    verify::{
        compute_content_digest, verify_snapshot_bytes, verify_snapshot_for_version,
        REMOTE_SNAPSHOT_SCHEMA_VERSION,
    },
    RemoteRegistrySyncStatus,
};
use crate::{models::spec, registry};

fn sample_snapshot(version: u64, keypair: Option<&Ed25519KeyPair>) -> Vec<u8> {
    let key_id = keypair.map(|_| "knovum-ed25519-v1");
    let mut payload = json!({
        "schemaVersion": REMOTE_SNAPSHOT_SCHEMA_VERSION,
        "version": version,
        "publishedAt": "2026-12-22T00:00:00.000Z",
        "minAppVersion": "0.6.2",
        "sha256": "",
        "keyId": key_id,
        "signature": null,
        "providers": [
            {
                "id": "fireworks-test",
                "displayName": "Fireworks AI",
                "logoUrl": "https://knovum.app/images/providers/fireworks.svg",
                "logoMonochrome": true,
                "textProtocol": "openai_chat",
                "imageProtocol": null,
                "videoProtocol": null,
                "supportedModelKinds": ["text"],
                "defaultBaseUrl": "https://api.fireworks.ai/inference/v1/",
                "endpointPresets": [],
                "supportsModelListing": true,
                "isLocal": false,
                "sortOrder": 999,
                "updatedAt": "2026-12-22T00:00:00.000Z"
            }
        ],
        "models": [
            {
                "id": "fireworks-test:llama-4",
                "providerId": "fireworks-test",
                "modelPattern": "llama-4",
                "displayName": "Llama 4",
                "kind": "text",
                "traits": ["tools", "reasoning"],
                "contextWindowTokens": 256000,
                "maxOutputTokens": 16384,
                "imageSpec": null,
                "videoSpec": null,
                "updatedAt": "2026-12-22T00:00:00.000Z"
            }
        ],
        "agents": [
            {
                "id": "remote_test_agent",
                "displayName": "Remote Test Agent",
                "connectionKind": "executable_cli",
                "executableNames": ["remote-agent"],
                "launchArgs": ["acp"],
                "launchEnv": { "REMOTE_AGENT_DISABLE_UPDATE": "1" },
                "npmAdapterPackage": null,
                "macosBundleIds": [],
                "windowsDisplayNames": [],
                "documentationUrl": "https://example.com/docs",
                "setupUrl": "https://example.com/setup",
                "sortOrder": 999,
                "updatedAt": "2026-12-22T00:00:00.000Z"
            },
            {
                "id": "unsafe_unpinned_agent",
                "displayName": "Unsafe Agent",
                "connectionKind": "node_adapter",
                "executableNames": ["unsafe"],
                "launchArgs": [],
                "launchEnv": {},
                "npmAdapterPackage": "@scope/pkg@latest",
                "macosBundleIds": [],
                "windowsDisplayNames": [],
                "documentationUrl": "https://example.com/docs",
                "setupUrl": "https://example.com/setup",
                "sortOrder": 1000,
                "updatedAt": "2026-12-22T00:00:00.000Z"
            }
        ]
    });

    let sha256 = compute_content_digest(&payload).expect("digest");
    payload["sha256"] = json!(sha256);

    if let Some(pair) = keypair {
        let envelope = format!(
            r#"{{"keyId":"knovum-ed25519-v1","version":{version},"minAppVersion":"0.6.2","publishedAt":"2026-12-22T00:00:00.000Z","sha256":"{sha256}"}}"#
        );
        let sig = pair.sign(envelope.as_bytes());
        let sig_b64 = base64::engine::general_purpose::STANDARD.encode(sig.as_ref());
        payload["signature"] = json!(sig_b64);
    }

    serde_json::to_vec(&payload).expect("serialize snapshot")
}

#[test]
fn verifies_signed_snapshot_and_rejects_tampering() {
    let rng = ring::rand::SystemRandom::new();
    let pkcs8 = Ed25519KeyPair::generate_pkcs8(&rng).expect("pkcs8");
    let pair = Ed25519KeyPair::from_pkcs8(pkcs8.as_ref()).expect("keypair");
    let pub_b64 = base64::engine::general_purpose::STANDARD.encode(pair.public_key().as_ref());

    let raw = sample_snapshot(3, Some(&pair));
    let verified = verify_snapshot_bytes(&raw, Some(&pub_b64)).expect("valid signed snapshot");
    assert_eq!(verified.version, 3);
    assert_eq!(verified.key_id.as_deref(), Some("knovum-ed25519-v1"));
    assert_eq!(verified.providers.len(), 1);
    assert_eq!(verified.models.len(), 1);

    let mut tampered: serde_json::Value = serde_json::from_slice(&raw).unwrap();
    tampered["providers"][0]["displayName"] = json!("Evil Provider");
    let tampered_bytes = serde_json::to_vec(&tampered).unwrap();
    assert!(verify_snapshot_bytes(&tampered_bytes, Some(&pub_b64)).is_err());

    let unsigned = sample_snapshot(3, None);
    assert!(verify_snapshot_bytes(&unsigned, Some(&pub_b64)).is_err());

    // Draft version 0 must always be rejected fail-closed.
    let draft_zero = sample_snapshot(0, None);
    assert!(verify_snapshot_bytes(&draft_zero, None).is_err());
}

#[test]
fn applies_snapshot_fail_closed_and_cleans_up_stores() {
    let _guard = super::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let raw = sample_snapshot(4, None);
    let verified = verify_snapshot_bytes(&raw, None).expect("valid unsigned snapshot");
    let outcome = apply_snapshot(verified, RemoteRegistrySyncStatus::Updated);

    assert_eq!(outcome.provider_count, 1);
    assert_eq!(outcome.model_count, 1);
    assert_eq!(outcome.agent_count, 1);

    assert!(registry::descriptor("fireworks-test").is_some());
    assert_eq!(
        spec::catalog::profile("fireworks-test", "llama-4-2026-12")
            .and_then(|profile| profile.max_input_tokens),
        Some(256_000)
    );
    assert!(knovum_external_agents::registry::descriptors()
        .iter()
        .any(|agent| agent.kind.as_str() == "remote_test_agent"));
    assert!(!knovum_external_agents::registry::descriptors()
        .iter()
        .any(|agent| agent.kind.as_str() == "unsafe_unpinned_agent"));

    registry::apply_snapshot_providers(Vec::new());
    spec::catalog::apply_snapshot_models(Vec::new());
    knovum_external_agents::apply_snapshot_agents(Vec::new());
}

#[test]
fn enforces_min_app_version_and_skips_unrecognized_future_protocols_per_entry() {
    let raw = sample_snapshot(5, None);
    assert!(verify_snapshot_for_version(&raw, None, "0.6.1").is_err());
    assert!(verify_snapshot_for_version(&raw, None, "0.6.2").is_ok());
    assert!(verify_snapshot_for_version(&raw, None, "1.0.0").is_ok());

    let mut payload: serde_json::Value = serde_json::from_slice(&raw).unwrap();
    payload["providers"].as_array_mut().unwrap().push(json!({
        "id": "future-vendor",
        "displayName": "Future Vendor",
        "textProtocol": "future_protocol_v9",
        "supportedModelKinds": ["text"],
        "defaultBaseUrl": "https://future.example.com/v1/",
        "updatedAt": "2026-12-22T00:00:00.000Z"
    }));
    payload["sha256"] = json!(compute_content_digest(&payload).expect("digest"));
    let updated = serde_json::to_vec(&payload).unwrap();

    let verified =
        verify_snapshot_bytes(&updated, None).expect("future entry should not brick snapshot");
    assert_eq!(verified.providers.len(), 1);
    assert_eq!(verified.providers[0].id, "fireworks-test");
}
