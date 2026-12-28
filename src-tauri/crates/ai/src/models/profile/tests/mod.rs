use super::{resolve, ModelProfile};
use crate::{
    contracts::{ModelKind, TextModelTrait},
    models::spec::catalog::{self, SnapshotModelSpec},
};

#[test]
fn resolves_token_limits_from_verified_cloud_catalog() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    catalog::apply_snapshot_models(vec![SnapshotModelSpec {
        id: "openai/gpt-5".to_owned(),
        provider_id: "openai".to_owned(),
        model_pattern: "gpt-5".to_owned(),
        kind: ModelKind::Text,
        traits: vec![TextModelTrait::Tools, TextModelTrait::Reasoning],
        context_window_tokens: Some(400_000),
        max_output_tokens: Some(128_000),
        image_spec: None,
        video_spec: None,
        credit_cost_input_per_1m: 0,
        credit_cost_output_per_1m: 0,
        credit_cost_per_request: 0,
        pricing_tiers: Vec::new(),
    }]);

    assert_eq!(
        resolve("openai", "gpt-5"),
        ModelProfile {
            max_input_tokens: Some(400_000),
            max_output_tokens: Some(128_000),
        }
    );
    assert_eq!(
        resolve("openai", "gpt-5-2026-12"),
        ModelProfile {
            max_input_tokens: Some(400_000),
            max_output_tokens: Some(128_000),
        }
    );
    assert_eq!(resolve("openai", "unlisted-model"), ModelProfile::default());
    assert_eq!(resolve("ollama", "gpt-5"), ModelProfile::default());

    catalog::apply_snapshot_models(Vec::new());
}
