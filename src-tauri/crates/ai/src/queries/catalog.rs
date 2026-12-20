use std::time::Duration;

use serde::Deserialize;

use crate::{contracts, providers};
use knovum_external_agents as external_agents;
use knovum_foundation_core::app_error::AppError;

const OLLAMA_TAGS_URL: &str = "http://127.0.0.1:11434/api/tags";
const OLLAMA_PROBE_TIMEOUT: Duration = Duration::from_millis(1_500);
const MAX_OLLAMA_MODELS: usize = 20;
const MAX_OLLAMA_RESPONSE_BYTES: usize = 256 * 1024;

#[derive(Deserialize)]
struct OllamaTagsResponse {
    #[serde(default)]
    models: Vec<OllamaTagEntry>,
}

#[derive(Deserialize)]
struct OllamaTagEntry {
    name: String,
}
pub async fn detect_external_agent_installations(
) -> Result<Vec<external_agents::ExternalAgentInstallation>, AppError> {
    external_agents::detect_external_agent_installations().await
}
pub async fn detect_local_ollama_models() -> Result<Vec<String>, AppError> {
    detect_local_ollama_models_impl().await
}

async fn detect_local_ollama_models_impl() -> Result<Vec<String>, AppError> {
    let Ok(client) = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(OLLAMA_PROBE_TIMEOUT)
        .build()
    else {
        return Ok(Vec::new());
    };
    let Ok(response) = client.get(OLLAMA_TAGS_URL).send().await else {
        return Ok(Vec::new());
    };
    if !response.status().is_success() {
        return Ok(Vec::new());
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_OLLAMA_RESPONSE_BYTES as u64)
    {
        return Ok(Vec::new());
    }
    let Ok(bytes) = response.bytes().await else {
        return Ok(Vec::new());
    };
    if bytes.len() > MAX_OLLAMA_RESPONSE_BYTES {
        return Ok(Vec::new());
    }
    let Ok(payload) = serde_json::from_slice::<OllamaTagsResponse>(&bytes) else {
        return Ok(Vec::new());
    };
    let mut names = Vec::new();
    for entry in payload.models {
        let trimmed = entry.name.trim();
        if !trimmed.is_empty() && !names.iter().any(|existing| existing == trimmed) {
            names.push(trimmed.to_owned());
            if names.len() >= MAX_OLLAMA_MODELS {
                break;
            }
        }
    }
    Ok(names)
}
pub fn list_external_agent_descriptors() -> Vec<external_agents::ExternalAgentDescriptor> {
    external_agents::registry::descriptors()
}
pub fn list_provider_descriptors() -> Vec<providers::registry::ProviderDescriptor> {
    providers::registry::descriptors().to_vec()
}

/// What one model accepts, so a caller offers only the input modes, frames and
/// lengths that model has instead of discovering a limit through a failed
/// request. Read-only: the catalog is static data.
pub fn get_model_spec(
    provider: contracts::ProviderKind,
    model: String,
) -> crate::models::spec::ModelSpec {
    crate::models::spec::resolve(provider, &model)
}
