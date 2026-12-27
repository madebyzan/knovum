use std::collections::HashSet;

use super::definitions;
mod image_transforms;

#[test]
fn registry_definitions_are_coherent() {
    let definitions = definitions();
    let ids = definitions
        .iter()
        .map(|definition| definition.id)
        .collect::<HashSet<_>>();

    assert_eq!(ids.len(), definitions.len());

    for definition in definitions {
        assert!(!definition.id.is_empty());
        assert!(definition.version > 0);
        let schema = super::parameter_schema(definition);
        let properties = schema
            .get("properties")
            .and_then(serde_json::Value::as_object);
        assert!(
            definition.impact == super::SpaceActionImpact::ReadOnly
                || !definition.input_roles.is_empty()
                || properties.is_some_and(|properties| !properties.is_empty()),
            "{}",
            definition.id
        );
        assert_eq!(
            definition.execution_capability.is_some(),
            definition.routing_purpose.is_some(),
        );

        let required = schema
            .get("required")
            .and_then(serde_json::Value::as_array)
            .map(Vec::as_slice)
            .unwrap_or_default();
        let parameter_keys = required
            .iter()
            .filter_map(serde_json::Value::as_str)
            .collect::<HashSet<_>>();
        assert_eq!(parameter_keys.len(), required.len());
    }
}

#[test]
fn parameter_validation_rejects_unknown_and_blank_values() {
    let definition = super::require("create-node").expect("registered action");
    assert!(super::validate_parameters(
        definition,
        &serde_json::json!({
            "kind": "note", "title": "Title", "content": "Body",
        })
    )
    .is_ok());
    assert!(super::validate_parameters(
        definition,
        &serde_json::json!({
            "kind": "markdown", "title": "Title", "content": "Body",
        })
    )
    .is_ok());
    assert!(super::validate_parameters(
        definition,
        &serde_json::json!({
            "kind": "note", "title": "", "content": "Body",
        })
    )
    .is_err());
    assert!(super::validate_parameters(
        definition,
        &serde_json::json!({
            "kind": "note", "title": "Title", "content": "Body", "unexpected": true,
        })
    )
    .is_err());
    assert!(super::validate_parameters(
        definition,
        &serde_json::json!({
            "kind": "image", "base64Data": "iVBORw0KGgo=",
        })
    )
    .is_err());
}

#[test]
fn parameter_contracts_are_json_schema_2020_12() {
    for definition in definitions() {
        let schema = super::parameter_schema(definition);
        assert_eq!(
            schema.get("$schema").and_then(serde_json::Value::as_str),
            Some("https://json-schema.org/draft/2020-12/schema"),
        );
    }
}

#[test]
fn every_durable_action_reaches_a_handler() {
    use super::SpaceActionExecutionMode;
    for definition in definitions() {
        if !matches!(definition.execution_mode, SpaceActionExecutionMode::Durable) {
            continue;
        }
        assert!(
            crate::spaces::derivation::action_execution::has_handler(definition.id),
            "durable Action {} has no registered handler",
            definition.id
        );
    }
}

#[test]
fn only_generations_run_without_a_selected_resource() {
    for definition in definitions() {
        let standalone = matches!(
            definition.id,
            "generate-document" | "render-document" | "generate-image" | "generate-video"
        );
        let expected = usize::from(!standalone && !definition.input_roles.is_empty());
        assert_eq!(definition.min_inputs, expected, "{}", definition.id);
    }
}

#[test]
fn every_registered_action_has_explicit_progressive_discovery_metadata() {
    for definition in definitions() {
        let summary = super::discovery::summary(definition.id);
        assert_ne!(
            summary, "Execute a registered Knovum Space Action.",
            "Action {} is missing an explicit discovery summary",
            definition.id
        );
        let specification = super::discovery::action_specification(definition);
        assert_eq!(specification["id"], definition.id);
        assert!(specification["parametersSchema"].is_object());
    }
}

#[test]
fn import_media_parameters_fail_fast_on_non_http_urls() {
    let def = super::require("import-media").unwrap();
    assert!(super::validate_parameters(
        def,
        &serde_json::json!({ "url": "https://www.youtube.com/watch?v=xsLOYZxIUqc" }),
    )
    .is_ok());
    assert!(super::validate_parameters(
        def,
        &serde_json::json!({ "url": "ftp://example.com/video.mp4" }),
    )
    .is_err());
    assert!(super::validate_parameters(def, &serde_json::json!({ "url": "not-a-url" }),).is_err());
}
