use super::*;
use serde_json::json;
fn configured() -> serde_json::Value {
    json!({
        "connections":[], "desktopAgents":[{"kind":"codex","enabled":true}],
        "defaults":{"writing":{"type":"agent","runtimeKind":"codex"},"agent":null,"visualUnderstanding":null,"translation":null,"imageGeneration":null,"videoGeneration":null}
    })
}
#[test]
fn local_model_contract_does_not_accept_an_agent_identity() {
    assert!(serde_json::from_value::<ModelTargetSelection>(
        json!({"type":"agent","runtimeKind":"codex"})
    )
    .is_err());
}
#[test]
fn explicit_slot_returns_exact_configured_target() {
    let mut value = configured();
    value["defaults"]["agent"] = json!({"type":"agent","runtimeKind":"qoder_cli"});
    let settings: AiSettings = serde_json::from_value(value).unwrap();
    assert_eq!(
        settings
            .defaults
            .target(crate::contracts::RoutingPurpose::Agent),
        Some(crate::contracts::TaskTarget::Agent {
            runtime_kind: knovum_external_agents::ExternalAgentKind::from_static("qoder_cli")
        })
    );
    assert_eq!(
        settings
            .defaults
            .target(crate::contracts::RoutingPurpose::Writing),
        Some(crate::contracts::TaskTarget::Agent {
            runtime_kind: knovum_external_agents::ExternalAgentKind::from_static("codex")
        })
    );
}
#[test]
fn disabled_agent_is_unavailable_and_local_model_capabilities_remain_enforced() {
    let mut value = configured();
    value["desktopAgents"] = json!([]);
    let error = resolve_task_settings(
        serde_json::from_value(value).unwrap(),
        TaskTargetSelection::Agent {
            runtime_kind: knovum_external_agents::ExternalAgentKind::from_static("codex"),
        },
        ExecutionCapability::VisionUnderstanding,
    )
    .unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation::app_error::AppErrorCode::AgentUnavailable
    );
    let mut value = configured();
    value["connections"] = json!([{"id":"byok","name":"User","provider":"openai","baseUrl":"https://api.openai.com/v1","enabled":true,"models":[{"id":"text","name":"Text","model":"text","kind":"chat","traits":[]}]}]);
    let selection = TaskTargetSelection::Model {
        connection_id: "byok".into(),
        model_id: "text".into(),
        temperature: 0.2,
    };
    let target = resolve_task_settings(
        serde_json::from_value(value.clone()).unwrap(),
        selection.clone(),
        ExecutionCapability::TextGeneration,
    )
    .unwrap();
    assert!(matches!(target, TaskExecutionTarget::Model(_)));
    let error = resolve_task_settings(
        serde_json::from_value(value).unwrap(),
        selection,
        ExecutionCapability::VisionUnderstanding,
    )
    .unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation::app_error::AppErrorCode::CapabilityNotSupported
    );
}

#[test]
fn settings_reject_url_credentials_without_reflecting_them() {
    let mut value = configured();
    value["connections"] = json!([{
        "id":"unsafe", "name":"Unsafe", "provider":"openai",
        "baseUrl":"https://user:secret@example.com/v1", "models":[]
    }]);
    let settings: AiSettings = serde_json::from_value(value).unwrap();
    let error = super::validation::validate(&settings).unwrap_err();
    assert_eq!(
        error.code,
        knovum_foundation::app_error::AppErrorCode::InvalidRequest
    );
    assert_eq!(error.message, "AI provider Base URL is invalid");
    assert!(!error.message.contains("secret"));
}

#[test]
fn available_models_projects_specs_defaults_and_filters_by_capability() {
    let mut value = configured();
    value["connections"] = json!([
        {
            "id": "dash",
            "name": "DashScope",
            "provider": "qwen",
            "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "models": [
                {
                    "id": "wan",
                    "name": "Wan 2.7 I2V",
                    "model": "wan2.7-i2v",
                    "kind": "video",
                    "traits": []
                },
                {
                    "id": "qwen-img",
                    "name": "Qwen Image",
                    "model": "qwen-image-2.0",
                    "kind": "image",
                    "traits": []
                }
            ]
        }
    ]);
    value["defaults"]["videoGeneration"] =
        json!({"type": "model", "connectionId": "dash", "modelId": "wan"});
    let settings: AiSettings = serde_json::from_value(value).unwrap();

    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    crate::registry::apply_snapshot_providers(vec![crate::registry::SnapshotProviderSpec {
        id: "qwen".to_owned(),
        display_name: "Alibaba Cloud Model Studio".to_owned(),
        logo_url: None,
        logo_monochrome: false,
        chat_protocol: Some(crate::contracts::ChatModelProtocol::OpenAiChat),
        image_protocol: Some(crate::registry::ImageProtocol::OpenAiImages),
        video_protocol: Some(crate::registry::VideoProtocol::OpenAiVideos),
        supported_model_kinds: vec![
            crate::contracts::ModelKind::Chat,
            crate::contracts::ModelKind::Image,
            crate::contracts::ModelKind::Video,
        ],
        default_base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1/".to_owned(),
        endpoint_presets: Vec::new(),
        supports_model_listing: true,
        is_local: false,
        is_managed: false,
        sort_order: 10,
    }]);
    let all = super::available_models::project(&settings, None);
    assert_eq!(all.len(), 2);

    let video_only =
        super::available_models::project(&settings, Some(ExecutionCapability::VideoGeneration));
    assert_eq!(video_only.len(), 1);
    assert_eq!(video_only[0].model_id, "wan");
    assert_eq!(
        video_only[0].default_for,
        vec![crate::contracts::RoutingPurpose::VideoGeneration]
    );
    assert!(video_only[0].video.is_some());
    assert!(video_only[0].image.is_none());
    crate::registry::apply_snapshot_providers(Vec::new());
}

#[test]
fn validation_survives_cold_start_and_enforces_species_once_snapshot_loads() {
    let _guard = crate::remote_registry::CATALOG_TEST_LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    crate::registry::apply_snapshot_providers(Vec::new());

    let mut value = configured();
    value["connections"] = json!([{
        "id": "img-conn",
        "name": "Saved Provider",
        "provider": "anthropic",
        "baseUrl": "https://api.anthropic.com/",
        "models": [{
            "id": "m1",
            "name": "Image Model",
            "model": "img-1",
            "kind": "image",
            "traits": []
        }]
    }]);
    let settings: AiSettings = serde_json::from_value(value).unwrap();
    // Before snapshot loads, persisted image models are not falsely rejected as chat-only.
    assert!(super::validation::validate(&settings).is_ok());

    // Once Cloud declares anthropic as chat-only, validation enforces the cloud contract strictly.
    crate::registry::apply_snapshot_providers(vec![crate::registry::SnapshotProviderSpec {
        id: "anthropic".to_owned(),
        display_name: "Anthropic".to_owned(),
        logo_url: None,
        logo_monochrome: true,
        chat_protocol: Some(crate::contracts::ChatModelProtocol::Anthropic),
        image_protocol: None,
        video_protocol: None,
        supported_model_kinds: vec![crate::contracts::ModelKind::Chat],
        default_base_url: "https://api.anthropic.com/".to_owned(),
        endpoint_presets: Vec::new(),
        supports_model_listing: true,
        is_local: false,
        is_managed: false,
        sort_order: 20,
    }]);
    assert!(super::validation::validate(&settings).is_err());
    crate::registry::apply_snapshot_providers(Vec::new());
}
