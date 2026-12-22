use serde_json::json;

use super::{candidate_chain, resolve_policy_target};
use crate::{
    contracts::{
        ExecutionCapability, PrivacyTier, RouteFallbackPolicy, TaskExecutionTarget, TaskTarget,
        TaskTargetSelection,
    },
    settings::contracts::AiSettings,
};

fn sample_settings(policy: RouteFallbackPolicy) -> AiSettings {
    let mut raw = json!({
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
                        "capabilities": ["text-generation", "tool-calling"]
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
                        "capabilities": ["text-generation", "tool-calling"]
                    }
                ]
            }
        ],
        "desktopAgents": [],
        "defaults": {
            "defaultTarget": { "type": "model", "connectionId": "cloud", "modelId": "gpt-5" },
            "writing": null,
            "agent": null,
            "visualUnderstanding": null,
            "translation": null,
            "imageGeneration": null,
            "videoGeneration": null
        }
    });
    raw["defaults"]["fallbackPolicy"] = serde_json::to_value(policy).unwrap();
    serde_json::from_value(raw).unwrap()
}

#[test]
fn strict_policy_never_silently_falls_back_to_another_model() {
    let primary = TaskTarget::Model {
        connection_id: "cloud".into(),
        model_id: "gpt-5".into(),
    };
    let chain = candidate_chain(primary.clone(), &RouteFallbackPolicy::Strict);
    assert_eq!(chain, vec![primary]);

    let settings = sample_settings(RouteFallbackPolicy::Strict);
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
}

#[test]
fn ordered_chain_falls_back_explicitly() {
    let settings = sample_settings(RouteFallbackPolicy::OrderedChain {
        chain: vec![TaskTarget::Model {
            connection_id: "local".into(),
            model_id: "qwen3".into(),
        }],
    });
    let target = resolve_policy_target(
        &settings,
        TaskTargetSelection::Model {
            connection_id: "cloud".into(),
            model_id: "gpt-5".into(),
            temperature: 0.2,
        },
        ExecutionCapability::TextGeneration,
        PrivacyTier::LocalOnly,
    )
    .expect("ordered chain falls back to loopback ollama");
    match target {
        TaskExecutionTarget::Model(model) => assert_eq!(model.provider, "ollama"),
        TaskExecutionTarget::Agent { .. } => panic!("expected local model target"),
    }
}
