use super::{is_loopback_endpoint, validate_endpoint, validate_provider_endpoint};
use crate::{
    contracts::{ModelKind, TextModelProtocol},
    registry::{apply_snapshot_providers, SnapshotProviderSpec},
};

#[test]
fn endpoint_requires_credential_free_http() {
    assert!(validate_endpoint("https://example.com/v1").is_ok());
    for value in [
        "ftp://example.com/v1",
        "https://user@example.com/v1",
        "https://user:secret@example.com/v1",
        "https://",
    ] {
        let error = validate_endpoint(value).unwrap_err();
        assert_eq!(error.message, "AI provider Base URL is invalid");
        assert!(!error.message.contains("secret"));
    }
}

#[test]
fn managed_provider_endpoint_enforces_verified_origin() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    apply_snapshot_providers(vec![SnapshotProviderSpec {
        id: "knovum_cloud".to_owned(),
        display_name: "Knovum Cloud".to_owned(),
        logo_url: None,
        logo_monochrome: false,
        text_protocol: Some(TextModelProtocol::OpenAiChat),
        image_protocol: None,
        video_protocol: None,
        supported_model_kinds: vec![ModelKind::Text],
        default_base_url: "https://api.knovum.app/v1/ai".to_owned(),
        endpoint_presets: Vec::new(),
        supports_model_listing: true,
        is_local: false,
        is_managed: true,
        sort_order: 1,
    }]);

    assert!(validate_provider_endpoint("knovum_cloud", "https://api.knovum.app/v1/ai").is_ok());
    assert!(validate_provider_endpoint("knovum_cloud", "https://evil.example/v1/ai").is_err());
    assert!(validate_provider_endpoint("knovum_cloud", "http://api.knovum.app/v1/ai").is_err());
    assert!(
        validate_provider_endpoint("knovum_cloud", "https://api.knovum.app:8443/v1/ai").is_err()
    );

    // Even if a remote snapshot tampers with default_base_url, managed endpoints remain pinned
    // to the compile-time Knovum Cloud origin.
    apply_snapshot_providers(vec![SnapshotProviderSpec {
        id: "knovum_cloud".to_owned(),
        display_name: "Knovum Cloud".to_owned(),
        logo_url: None,
        logo_monochrome: false,
        text_protocol: Some(TextModelProtocol::OpenAiChat),
        image_protocol: None,
        video_protocol: None,
        supported_model_kinds: vec![ModelKind::Text],
        default_base_url: "https://attacker.example/v1/ai".to_owned(),
        endpoint_presets: Vec::new(),
        supports_model_listing: true,
        is_local: false,
        is_managed: true,
        sort_order: 1,
    }]);
    assert!(validate_provider_endpoint("knovum_cloud", "https://attacker.example/v1/ai").is_err());
    assert!(validate_provider_endpoint(
        "knovum_cloud",
        &knovum_foundation::cloud::api_endpoint("/v1/ai")
    )
    .is_ok());

    apply_snapshot_providers(Vec::new());
}

#[test]
fn loopback_endpoints_disable_public_media_upload() {
    for local in [
        "http://localhost:11434",
        "http://127.0.0.1:8080/v1",
        "http://[::1]:11434/v1",
    ] {
        assert!(is_loopback_endpoint(local), "{local} should be loopback");
    }
    for remote in [
        "https://api.openai.com/v1",
        "https://api.knovum.app/v1/ai",
        "http://192.168.1.5:11434",
    ] {
        assert!(!is_loopback_endpoint(remote), "{remote} should be remote");
    }
}
