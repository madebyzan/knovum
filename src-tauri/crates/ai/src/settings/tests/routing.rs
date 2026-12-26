use serde_json::json;

use super::resolve_policy_target;
use crate::{
    contracts::{ExecutionCapability, PrivacyTier, TaskExecutionTarget, TaskTargetSelection},
    settings::contracts::AiSettings,
};

fn sample_settings() -> AiSettings {
    let raw = json!({
        "connections": [
            {
                "id": "cloud",
                "name": "OpenAI",
                "provider": "openai",
                "baseUrl": "https://api.openai.com/v1",
                "enabled": true,
                "models": [
                    {
                        "id": "gpt-5",
                        "name": "GPT-5",
                        "model": "gpt-5",
                        "kind": "chat",
                        "traits": ["tools"]
                    }
                ]
            },
            {
                "id": "local",
                "name": "Ollama",
                "provider": "ollama",
                "baseUrl": "http://127.0.0.1:11434",
                "enabled": true,
                "models": [
                    {
                        "id": "qwen3",
                        "name": "Qwen 3",
                        "model": "qwen3:8b",
                        "kind": "chat",
                        "traits": ["tools"]
                    }
                ]
            }
        ],
        "desktopAgents": [],
        "defaults": {
            "writing": null,
            "agent": null,
            "visualUnderstanding": null,
            "translation": null,
            "imageGeneration": null,
            "videoGeneration": null
        }
    });
    serde_json::from_value(raw).unwrap()
}

#[test]
fn local_only_privacy_tier_rejects_cloud_models_and_allows_loopback_models() {
    let settings = sample_settings();
    let err = resolve_policy_target(
        &settings,
        TaskTargetSelection::Model {
            connection_id: "cloud".into(),
            model_id: "gpt-5".into(),
            temperature: 0.2,
        },
        ExecutionCapability::TextGeneration,
        PrivacyTier::LocalOnly,
    )
    .unwrap_err();
    assert!(err.message.contains("Local-only"));

    let target = resolve_policy_target(
        &settings,
        TaskTargetSelection::Model {
            connection_id: "local".into(),
            model_id: "qwen3".into(),
            temperature: 0.2,
        },
        ExecutionCapability::TextGeneration,
        PrivacyTier::LocalOnly,
    )
    .expect("loopback ollama target satisfies LocalOnly privacy tier");
    match target {
        TaskExecutionTarget::Model(model) => assert_eq!(model.provider, "ollama"),
        TaskExecutionTarget::Agent { .. } => panic!("expected local model target"),
    }
}

#[test]
fn local_only_privacy_tier_rejects_cloud_backed_desktop_agents() {
    let mut settings = sample_settings();
    settings
        .desktop_agents
        .push(crate::settings::contracts::ExternalAgent {
            kind: knovum_external_agents::ExternalAgentKind::from_static("codex"),
            enabled: true,
            deliverables: Vec::new(),
            approval_mode: knovum_external_agents::AgentApprovalMode::WorkspaceAuto,
        });
    let err = resolve_policy_target(
        &settings,
        TaskTargetSelection::Agent {
            runtime_kind: knovum_external_agents::ExternalAgentKind::from_static("codex"),
        },
        ExecutionCapability::TextGeneration,
        PrivacyTier::LocalOnly,
    )
    .unwrap_err();
    assert!(err.message.contains("Local-only"));
}
