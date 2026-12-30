use super::browser_auth::{
    build_desktop_auth_url, compute_pkce_challenge, generate_random_b64url, states_match,
};
use super::client::{parse_error_message, validate_cloud_url, validate_device_id};

#[test]
fn pkce_challenge_matches_rfc_7636_s256_vector() {
    let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    assert_eq!(
        compute_pkce_challenge(verifier),
        "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
    );
}

#[test]
fn generates_url_safe_non_empty_pkce_tokens() {
    let token = generate_random_b64url(32).expect("random token");
    assert!(token.len() >= 43);
    assert!(!token.contains('+') && !token.contains('/') && !token.contains('='));
}

#[test]
fn builds_desktop_auth_handoff_url_with_query_params() {
    let url = build_desktop_auth_url(
        "https://knovum.app",
        "challenge123",
        "state456",
        54321,
        "MacBook Pro",
        "macos-arm64",
    )
    .expect("valid auth URL");
    assert!(url.starts_with("https://knovum.app/auth/desktop?"));
    assert!(url.contains("code_challenge=challenge123"));
    assert!(url.contains("state=state456"));
    assert!(url.contains("port=54321"));
}

#[test]
fn validates_state_tokens_in_constant_time() {
    assert!(states_match("abc123", "abc123"));
    assert!(!states_match("abc123", "abc124"));
    assert!(!states_match("abc123", "abc12"));
}

#[test]
fn validates_cloud_api_urls_and_rejects_credentials_or_plain_remote_http() {
    assert!(validate_cloud_url("https://api.knovum.app/v1/auth/me").is_ok());
    assert!(validate_cloud_url("http://127.0.0.1:8787/v1/auth/me").is_ok());
    assert!(validate_cloud_url("http://localhost:8787/v1/auth/me").is_ok());
    assert!(validate_cloud_url("http://api.knovum.app/v1/auth/me").is_err());
    assert!(validate_cloud_url("https://user:pass@api.knovum.app/v1/auth/me").is_err());
}

#[test]
fn rejects_device_ids_with_path_traversal_or_separators() {
    assert_eq!(
        validate_device_id("dev_1234-abcd").expect("valid device id"),
        "dev_1234-abcd"
    );
    assert!(validate_device_id("").is_err());
    assert!(validate_device_id("../me").is_err());
    assert!(validate_device_id("a/b").is_err());
    assert!(validate_device_id("id?foo=bar").is_err());
}

#[test]
fn extracts_nested_and_flat_cloud_error_messages() {
    let nested = br#"{"error":{"code":"AUTH_FAILED","message":"Invalid email or password."}}"#;
    assert_eq!(
        parse_error_message(401, nested),
        "Invalid email or password."
    );
    let flat = br#"{"message":"Session expired."}"#;
    assert_eq!(parse_error_message(400, flat), "Session expired.");
    assert_eq!(
        parse_error_message(502, b"not json"),
        "Knovum Cloud returned HTTP 502."
    );
}

#[test]
fn validates_temp_media_mime_types_and_size_bounds() {
    use super::media::validate_temp_media_input;

    for mime in [
        "image/png",
        "image/jpeg",
        "IMAGE/WEBP; charset=utf-8",
        "image/gif",
        "video/mp4",
        "video/webm",
    ] {
        assert!(validate_temp_media_input(1024, mime).is_ok(), "{mime}");
    }
    assert!(validate_temp_media_input(0, "image/png").is_err());
    assert!(validate_temp_media_input(20 * 1024 * 1024 + 1, "image/png").is_err());
    for bad in ["image/svg+xml", "text/html", "application/pdf", ""] {
        assert!(validate_temp_media_input(1024, bad).is_err(), "{bad}");
    }
}

#[test]
fn cloud_feature_flags_deserialize_all_fields_with_defaults() {
    use super::contracts::CloudFeatureFlags;

    let parsed: CloudFeatureFlags = serde_json::from_str(
        r#"{
            "subscriptionsEnabled": true,
            "managedAiEnabled": true,
            "redemptionsEnabled": true,
            "referralsEnabled": false,
            "cloudBackupEnabled": true,
            "signupsEnabled": true,
            "maintenanceMode": false
        }"#,
    )
    .expect("deserialize feature flags");
    assert!(parsed.cloud_backup_enabled);
    assert!(parsed.signups_enabled);
    assert!(!parsed.maintenance_mode);

    let defaults: CloudFeatureFlags = serde_json::from_str("{}").expect("defaults");
    assert!(!defaults.cloud_backup_enabled);
    assert!(!defaults.maintenance_mode);
}
