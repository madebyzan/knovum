use super::*;
use serde_json::json;
fn configured() -> serde_json::Value {
    json!({
        "connections":[], "desktopAgents":[{"kind":"codex","enabled":true}],
        "defaults":{"defaultTarget":{"type":"agent","runtimeKind":"codex"},"writing":null,"agent":null,"visualUnderstanding":null,"translation":null,"imageGeneration":null,"videoGeneration":null}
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
fn explicit_override_precedes_the_default_execution_method() {
    let mut value = configured();
    value["defaults"]["agent"] = json!({"type":"agent","runtimeKind":"qoder_cli"});
    let settings: AiSettings = serde_json::from_value(value).unwrap();
    assert_eq!(
        settings
            .defaults
            .target(crate::ai::contracts::RoutingPurpose::Agent),
        Some(crate::ai::contracts::TaskTarget::Agent {
            runtime_kind: crate::external_agents::ExternalAgentKind::QoderCli
        })
    );
    assert_eq!(
        settings
            .defaults
            .target(crate::ai::contracts::RoutingPurpose::Writing),
        Some(crate::ai::contracts::TaskTarget::Agent {
            runtime_kind: crate::external_agents::ExternalAgentKind::Codex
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
            runtime_kind: crate::external_agents::ExternalAgentKind::Codex,
        },
        ExecutionCapability::VisionUnderstanding,
    )
    .unwrap_err();
    assert_eq!(
        error.code,
        crate::foundation::app_error::AppErrorCode::AgentUnavailable
    );
    let mut value = configured();
    value["connections"] = json!([{"id":"byok","name":"User","provider":"openai","baseUrl":"https://api.openai.com/v1","models":[{"id":"text","name":"Text","model":"text","capabilities":["text-generation"],"builtinAgent":false}]}]);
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
        crate::foundation::app_error::AppErrorCode::CapabilityNotSupported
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
        crate::foundation::app_error::AppErrorCode::InvalidRequest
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
                    "capabilities": ["video-generation"],
                    "builtinAgent": false
                },
                {
                    "id": "qwen-img",
                    "name": "Qwen Image",
                    "model": "qwen-image-2.0",
                    "capabilities": ["image-generation"],
                    "builtinAgent": false
                }
            ]
        }
    ]);
    value["defaults"]["videoGeneration"] =
        json!({"type": "model", "connectionId": "dash", "modelId": "wan"});
    let settings: AiSettings = serde_json::from_value(value).unwrap();

    let all = super::available_models::project(&settings, None);
    assert_eq!(all.len(), 2);

    let video_only =
        super::available_models::project(&settings, Some(ExecutionCapability::VideoGeneration));
    assert_eq!(video_only.len(), 1);
    assert_eq!(video_only[0].model_id, "wan");
    assert_eq!(
        video_only[0].default_for,
        vec![crate::ai::contracts::RoutingPurpose::VideoGeneration]
    );
    assert!(video_only[0].video.is_some());
    assert!(video_only[0].image.is_none());
}
