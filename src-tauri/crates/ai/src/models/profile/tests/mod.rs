use super::{catalog::Catalog, ModelProfile};

const PUBLISHED: &str = r#"{
  "openai": { "id": "openai", "models": {
    "gpt-5": { "limit": { "context": 400000, "input": 272000, "output": 128000 } },
    "gpt-4o": { "limit": { "context": 128000, "output": 16384 } }
  } },
  "alibaba-cn": { "id": "alibaba-cn", "models": {
    "qwen-plus": { "limit": { "context": 1000000, "output": 32768 } }
  } },
  "alibaba": { "id": "alibaba", "models": {
    "qwen-plus": { "limit": { "context": 131072, "output": 8192 } },
    "qwen-max": { "limit": { "context": 32768, "output": 8192 } }
  } },
  "reseller": { "id": "reseller", "models": {
    "gpt-4o": { "limit": { "context": 64000, "output": 32000 } },
    "unknown-limits": { "limit": { "context": 0, "output": 0 } },
    "no-limit": {}
  } },
  "empty": { "id": "empty", "models": {} }
}"#;

fn catalog() -> Catalog {
    Catalog::parse(PUBLISHED.as_bytes(), 0).expect("published catalog parses")
}

fn limits(input: u32, output: u32) -> ModelProfile {
    ModelProfile {
        max_input_tokens: Some(input),
        max_output_tokens: Some(output),
    }
}

#[test]
fn a_published_input_limit_takes_precedence_over_the_context_window() {
    assert_eq!(
        catalog().profile("openai", "gpt-5"),
        limits(272_000, 128_000)
    );
    assert_eq!(
        catalog().profile("openai", "gpt-4o"),
        limits(128_000, 16_384)
    );
}

#[test]
fn a_provider_reads_its_own_listings_and_falls_back_conservatively() {
    assert_eq!(
        catalog().profile("alibaba-cn", "qwen-plus"),
        limits(1_000_000, 32_768)
    );
    assert_eq!(
        catalog().profile("alibaba", "qwen-max"),
        limits(32_768, 8_192)
    );
    assert_eq!(
        catalog().profile("anthropic", "gpt-4o"),
        limits(64_000, 16_384)
    );
}

#[test]
fn a_generic_endpoint_applies_the_limits_every_listing_honours() {
    assert_eq!(
        catalog().profile("openai-compatible", "gpt-4o"),
        limits(64_000, 16_384)
    );
}

#[test]
fn unpublished_limits_stay_unknown() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    crate::registry::apply_snapshot_providers(vec![crate::registry::SnapshotProviderSpec {
        id: "ollama".to_owned(),
        display_name: "Ollama".to_owned(),
        chat_protocol: Some(crate::contracts::ChatModelProtocol::Ollama),
        media_protocol: None,
        image_reference_protocol: None,
        default_base_url: "http://localhost:11434/".to_owned(),
        endpoint_presets: Vec::new(),
        capabilities: vec![crate::contracts::ExecutionCapability::TextGeneration],
        supports_model_listing: true,
        is_local: true,
        sort_order: 10,
    }]);
    let catalog = catalog();
    for model in ["unknown-limits", "no-limit", "never-listed"] {
        assert_eq!(
            catalog.profile("openai-compatible", model),
            ModelProfile::default()
        );
    }
    assert_eq!(
        catalog.profile("ollama", "qwen-plus"),
        ModelProfile::default()
    );
    crate::registry::apply_snapshot_providers(Vec::new());
}

#[test]
fn a_catalog_without_any_limit_is_rejected() {
    assert!(Catalog::parse(br#"{"empty": {"models": {}}}"#, 0).is_err());
    assert!(Catalog::parse(b"[]", 0).is_err());
}
