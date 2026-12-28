use super::*;
use knovum_ai::contracts::{ImageAspectRatio, ModelKind};
use knovum_ai::models::spec::{
    catalog::{self, SnapshotModelSpec},
    ImageModelSpec,
};

fn target(provider: &str, model: &str) -> ModelExecutionTarget {
    ModelExecutionTarget {
        kind: ModelKind::Text,
        traits: Vec::new(),
        provider: provider.into(),
        model: model.into(),
        base_url: String::new(),
        temperature: 0.0,
        secret_key: String::new(),
        privacy_tier: knovum_ai::contracts::PrivacyTier::Standard,
    }
}

/// The catalog is the authority: a model routes a remote operation exactly when
/// the spec it is catalogued with reads a reference image.
#[test]
fn remote_operations_follow_the_catalogued_image_spec() {
    catalog::apply_snapshot_models(vec![
        SnapshotModelSpec {
            id: "gemini/gemini-2.5-flash-image".to_owned(),
            provider_id: "gemini".to_owned(),
            model_pattern: "gemini-2.5-flash-image".to_owned(),
            kind: ModelKind::Image,
            traits: Vec::new(),
            context_window_tokens: None,
            max_output_tokens: None,
            image_spec: Some(ImageModelSpec::with_references(
                3,
                7 * 1024 * 1024,
                ImageAspectRatio::ALL.to_vec(),
            )),
            video_spec: None,
            credit_cost_input_per_1m: 0,
            credit_cost_output_per_1m: 0,
            credit_cost_per_request: 0,
            pricing_tiers: Vec::new(),
        },
        SnapshotModelSpec {
            id: "openai/gpt-image-2.6".to_owned(),
            provider_id: "openai".to_owned(),
            model_pattern: "gpt-image-2.6".to_owned(),
            kind: ModelKind::Image,
            traits: Vec::new(),
            context_window_tokens: None,
            max_output_tokens: None,
            image_spec: Some(ImageModelSpec::prompt_only(ImageAspectRatio::ALL.to_vec())),
            video_spec: None,
            credit_cost_input_per_1m: 0,
            credit_cost_output_per_1m: 0,
            credit_cost_per_request: 0,
            pricing_tiers: Vec::new(),
        },
    ]);

    assert!(supports_remote_operations(&target(
        "gemini",
        "gemini-2.5-flash-image"
    )));
    assert!(!supports_remote_operations(&target(
        "openai",
        "gpt-image-2.6"
    )));
    assert!(!supports_remote_operations(&target(
        "anthropic",
        "claude-sonnet-4-5"
    )));

    catalog::apply_snapshot_models(Vec::new());
}
