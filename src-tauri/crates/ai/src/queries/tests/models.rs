use super::{models_endpoint, parse_models, ProviderModelOption};
use crate::{
    contracts::{ModelKind, TextModelTrait},
    registry::ListingScheme,
    transport::is_loopback_url,
};

#[test]
fn detects_loopback_hosts_for_direct_local_listing() {
    assert!(is_loopback_url(
        &reqwest::Url::parse("http://localhost:11434/").unwrap()
    ));
    assert!(is_loopback_url(
        &reqwest::Url::parse("http://127.0.0.1:1234/v1/").unwrap()
    ));
    assert!(!is_loopback_url(
        &reqwest::Url::parse("https://maas.qianwenaiapi.com/compatible-mode/v1/").unwrap()
    ));
}

#[test]
fn derives_models_endpoint_per_listing_scheme() {
    assert_eq!(
        models_endpoint(
            ListingScheme::OpenAiModels,
            "https://maas.qianwenaiapi.com/compatible-mode/v1/"
        ),
        "https://maas.qianwenaiapi.com/compatible-mode/v1/models"
    );
    assert_eq!(
        models_endpoint(ListingScheme::AnthropicModels, "https://api.anthropic.com/"),
        "https://api.anthropic.com/v1/models"
    );
    assert_eq!(
        models_endpoint(
            ListingScheme::AnthropicModels,
            "https://api.anthropic.com/v1/"
        ),
        "https://api.anthropic.com/v1/models"
    );
    assert_eq!(
        models_endpoint(
            ListingScheme::GeminiModels,
            "https://generativelanguage.googleapis.com/v1beta/"
        ),
        "https://generativelanguage.googleapis.com/v1beta/models"
    );
    assert_eq!(
        models_endpoint(ListingScheme::OllamaTags, "http://localhost:11434/v1/"),
        "http://localhost:11434/api/tags"
    );
}

#[test]
fn parses_openai_together_anthropic_gemini_and_ollama_model_payloads() {
    let openai = parse_models(
        ListingScheme::OpenAiModels,
        br#"{"data":[{"id":"qwen3.8-max"},{"id":"wan2.7-image-pro"},{"id":"qwen3.8-max"}]}"#,
    )
    .unwrap();
    assert_eq!(
        openai,
        vec![
            ProviderModelOption {
                id: "qwen3.8-max".into(),
                display_name: None,
                kind: None,
                traits: None,
            },
            ProviderModelOption {
                id: "wan2.7-image-pro".into(),
                display_name: None,
                kind: None,
                traits: None,
            },
        ]
    );

    let together = parse_models(
        ListingScheme::OpenAiModels,
        br#"[{"id":"meta-llama/Llama-3.3-70B","display_name":"Llama 3.3 70B"}]"#,
    )
    .unwrap();
    assert_eq!(
        together,
        vec![ProviderModelOption {
            id: "meta-llama/Llama-3.3-70B".into(),
            display_name: Some("Llama 3.3 70B".into()),
            kind: None,
            traits: None,
        }]
    );

    let managed = parse_models(
        ListingScheme::OpenAiModels,
        br#"{"object":"list","data":[
            {"id":"doubao/doubao-seedance-2-5","displayName":"Doubao Seedance 2.5","kind":"video","traits":["tools"]},
            {"id":"deepseek/deepseek-flash","displayName":"DeepSeek V4.1 Flash","kind":"text","traits":["tools","vision","reasoning","unknown"]},
            {"id":"future/audio-1","displayName":"Audio 1","kind":"audio"}
        ]}"#,
    )
    .unwrap();
    assert_eq!(
        managed,
        vec![
            ProviderModelOption {
                id: "deepseek/deepseek-flash".into(),
                display_name: Some("DeepSeek V4.1 Flash".into()),
                kind: Some(ModelKind::Text),
                traits: Some(vec![
                    TextModelTrait::Tools,
                    TextModelTrait::Vision,
                    TextModelTrait::Reasoning,
                ]),
            },
            ProviderModelOption {
                id: "doubao/doubao-seedance-2-5".into(),
                display_name: Some("Doubao Seedance 2.5".into()),
                kind: Some(ModelKind::Video),
                traits: None,
            },
            ProviderModelOption {
                id: "future/audio-1".into(),
                display_name: Some("Audio 1".into()),
                kind: None,
                traits: None,
            },
        ]
    );

    let gemini = parse_models(
        ListingScheme::GeminiModels,
        br#"{"models":[{"name":"models/gemini-2.5-pro","displayName":"Gemini 2.5 Pro"}]}"#,
    )
    .unwrap();
    assert_eq!(
        gemini,
        vec![ProviderModelOption {
            id: "gemini-2.5-pro".into(),
            display_name: Some("Gemini 2.5 Pro".into()),
            kind: None,
            traits: None,
        }]
    );

    let ollama = parse_models(
        ListingScheme::OllamaTags,
        br#"{"models":[{"name":"qwen3:8b"},{"name":"llama3.3:latest"}]}"#,
    )
    .unwrap();
    assert_eq!(ollama.len(), 2);
    assert_eq!(ollama[0].id, "llama3.3:latest");
}
