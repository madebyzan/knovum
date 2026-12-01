use super::*;
use crate::ai::contracts::ImageInputMode;
use crate::ai::models::spec::catalog;

fn target(provider: &str, model: &str) -> ModelExecutionTarget {
    ModelExecutionTarget {
        capabilities: vec![crate::ai::contracts::ExecutionCapability::TextGeneration],
        provider: provider.into(),
        model: model.into(),
        base_url: String::new(),
        temperature: 0.0,
        secret_key: String::new(),
    }
}

/// The catalog is the authority: a model routes a remote operation exactly when
/// the spec it is catalogued with reads a reference image.
#[test]
fn remote_operations_follow_the_catalogued_image_spec() {
    for (provider, model, spec) in catalog::catalogued() {
        let reads_reference = spec
            .image
            .as_ref()
            .is_some_and(|image_spec| image_spec.supports(ImageInputMode::ImageToImage));
        assert_eq!(
            supports_remote_operations(&target(provider.as_str(), model)),
            reads_reference,
            "{provider}: {model} routes exactly when its catalogued spec reads a reference"
        );
    }
}

#[test]
fn a_catalogued_model_that_reads_a_reference_image_runs_a_remote_operation() {
    for (provider, model) in [
        ("qwen", "wanx2.1-imageedit"),
        ("qwen", "qwen-image-3.0-pro-2026-06-22"),
        ("gemini", "gemini-2.5-flash-image"),
        ("gemini", "gemini-3-pro-image"),
    ] {
        assert!(
            supports_remote_operations(&target(provider, model)),
            "{provider}: {model} reads a reference image"
        );
    }
}

#[test]
fn a_model_that_takes_a_prompt_only_cannot_run_a_remote_operation() {
    for (provider, model) in [
        ("qwen", "wan2.2-t2i"),
        ("qwen", "z-image-turbo"),
        ("anthropic", "claude-sonnet-4"),
    ] {
        assert!(
            !supports_remote_operations(&target(provider, model)),
            "{provider}: {model} reads no reference image"
        );
    }
}
