use std::{collections::HashSet, time::Duration};

use crate::AiRuntime;
use serde::{Deserialize, Serialize};

use crate::{
    contracts::{ModelKind, TextModelTrait},
    registry::{self, AuthScheme, ListingScheme},
    transport::{http_client, is_loopback_url, response},
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

const MODEL_LIST_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_MODEL_LIST_BYTES: usize = 4 * 1024 * 1024;
const MAX_RETURNED_MODELS: usize = 500;
const ANTHROPIC_VERSION: &str = "2023-06-01";

#[derive(Clone, Debug, Eq, PartialEq, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ProviderModelOption {
    pub id: String,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<ModelKind>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub traits: Option<Vec<TextModelTrait>>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum OpenAiModelsEnvelope {
    Wrapped { data: Vec<OpenAiModelEntry> },
    Direct(Vec<OpenAiModelEntry>),
}

#[derive(Deserialize)]
struct OpenAiModelEntry {
    id: String,
    #[serde(default, alias = "displayName")]
    display_name: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    kind: Option<String>,
    #[serde(default)]
    traits: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct GeminiModelsEnvelope {
    #[serde(default)]
    models: Vec<GeminiModelEntry>,
}

#[derive(Deserialize)]
struct GeminiModelEntry {
    name: String,
    #[serde(default, rename = "displayName")]
    display_name: Option<String>,
}

#[derive(Deserialize)]
struct OllamaTagsEnvelope {
    #[serde(default)]
    models: Vec<OllamaTagEntry>,
}

#[derive(Deserialize)]
struct OllamaTagEntry {
    name: String,
}

pub async fn fetch_provider_models(
    app: AiRuntime,
    connection_id: String,
) -> Result<Vec<ProviderModelOption>, AppError> {
    let connection = crate::settings::load_connection(&app, &connection_id)?;
    let profile = registry::listing_profile(&connection.provider);
    if profile.listing_scheme == ListingScheme::Unsupported {
        return Err(AppError::unsupported(format!(
            "{} does not expose a model listing endpoint",
            profile.display_name
        )));
    }
    let endpoint_url =
        crate::transport::validate_provider_endpoint(&connection.provider, &connection.base_url)?;
    let secret_key = format!("integrations.ai.connections.{connection_id}.api-key");
    let api_key =
        crate::transport::resolve_provider_secret(&connection.provider, &secret_key).await?;
    let url = models_endpoint(profile.listing_scheme, &connection.base_url);
    let client = listing_client(&endpoint_url)?;
    let request = apply_auth(
        client.get(&url).timeout(MODEL_LIST_TIMEOUT),
        profile.auth_scheme,
        api_key.as_deref(),
    );
    let raw = request.send().await.map_err(|error| {
        AppError::new(
            AppErrorCode::ProviderRequestFailed,
            format_transport_error(profile.is_local, error),
        )
    })?;
    let status = raw.status();
    let bytes = response::read_bytes(raw, MAX_MODEL_LIST_BYTES).await?;
    if !status.is_success() {
        return Err(AppError::new(
            AppErrorCode::ProviderRequestFailed,
            format_http_error(status.as_u16(), &bytes),
        ));
    }
    parse_models(profile.listing_scheme, &bytes)
}

fn listing_client(endpoint: &reqwest::Url) -> AppResult<reqwest::Client> {
    if is_loopback_url(endpoint) {
        return reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(MODEL_LIST_TIMEOUT)
            .build()
            .map_err(|error| AppError::internal(error.to_string()));
    }
    Ok(http_client().clone())
}

fn format_transport_error(is_local: bool, error: reqwest::Error) -> String {
    if error.is_timeout() {
        return "Timed out while fetching models. Check your network connection or enter the model ID manually."
            .to_owned();
    }
    if error.is_connect() {
        return if is_local {
            "Could not connect to the local model service. Ensure it is running and verify the API base URL."
                .to_owned()
        } else {
            "Could not reach the provider endpoint. Check your network connection and API base URL."
                .to_owned()
        };
    }
    let detail = error.without_url().to_string();
    format!("Could not fetch models ({detail}).")
}

pub(super) fn models_endpoint(scheme: ListingScheme, base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    match scheme {
        ListingScheme::AnthropicModels => {
            if trimmed.ends_with("/v1") {
                format!("{trimmed}/models")
            } else {
                format!("{trimmed}/v1/models")
            }
        }
        ListingScheme::OllamaTags => {
            let root = trimmed.strip_suffix("/v1").unwrap_or(trimmed);
            format!("{root}/api/tags")
        }
        ListingScheme::OpenAiModels | ListingScheme::GeminiModels | ListingScheme::Unsupported => {
            format!("{trimmed}/models")
        }
    }
}

fn apply_auth(
    request: reqwest::RequestBuilder,
    scheme: AuthScheme,
    api_key: Option<&str>,
) -> reqwest::RequestBuilder {
    let Some(key) = api_key else {
        return request;
    };
    match scheme {
        AuthScheme::AnthropicApiKey => request
            .header("x-api-key", key)
            .header("anthropic-version", ANTHROPIC_VERSION),
        AuthScheme::GeminiApiKey => request.header("x-goog-api-key", key),
        AuthScheme::None => request,
        AuthScheme::Bearer => request.bearer_auth(key),
    }
}

pub(super) fn parse_models(
    scheme: ListingScheme,
    bytes: &[u8],
) -> AppResult<Vec<ProviderModelOption>> {
    let parsed: Vec<ProviderModelOption> = match scheme {
        ListingScheme::GeminiModels => {
            let envelope: GeminiModelsEnvelope = serde_json::from_slice(bytes)
                .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))?;
            envelope
                .models
                .into_iter()
                .map(|entry| {
                    let id = entry
                        .name
                        .strip_prefix("models/")
                        .unwrap_or(&entry.name)
                        .to_owned();
                    ProviderModelOption {
                        id,
                        display_name: clean_display_name(entry.display_name),
                        kind: None,
                        traits: None,
                    }
                })
                .collect()
        }
        ListingScheme::OllamaTags => {
            let envelope: OllamaTagsEnvelope = serde_json::from_slice(bytes)
                .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))?;
            envelope
                .models
                .into_iter()
                .map(|entry| ProviderModelOption {
                    id: entry.name,
                    display_name: None,
                    kind: None,
                    traits: None,
                })
                .collect()
        }
        ListingScheme::OpenAiModels
        | ListingScheme::AnthropicModels
        | ListingScheme::Unsupported => {
            let envelope: OpenAiModelsEnvelope = serde_json::from_slice(bytes)
                .map_err(|error| AppError::new(AppErrorCode::InvalidResponse, error.to_string()))?;
            let entries = match envelope {
                OpenAiModelsEnvelope::Wrapped { data } => data,
                OpenAiModelsEnvelope::Direct(items) => items,
            };
            entries
                .into_iter()
                .map(|entry| {
                    let kind = entry.kind.as_deref().and_then(parse_model_kind);
                    let traits = entry
                        .traits
                        .filter(|_| matches!(kind, None | Some(ModelKind::Text)))
                        .map(parse_chat_traits);
                    ProviderModelOption {
                        id: entry.id,
                        display_name: clean_display_name(entry.display_name.or(entry.name)),
                        kind,
                        traits,
                    }
                })
                .collect()
        }
    };
    Ok(normalize_options(parsed))
}

fn parse_model_kind(raw: &str) -> Option<ModelKind> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "text" => Some(ModelKind::Text),
        "image" => Some(ModelKind::Image),
        "video" => Some(ModelKind::Video),
        _ => None,
    }
}

fn parse_chat_traits(raw: Vec<String>) -> Vec<TextModelTrait> {
    let mut traits = Vec::new();
    for item in raw {
        let parsed = match item.trim().to_ascii_lowercase().as_str() {
            "tools" => Some(TextModelTrait::Tools),
            "vision" => Some(TextModelTrait::Vision),
            "reasoning" => Some(TextModelTrait::Reasoning),
            _ => None,
        };
        if let Some(trait_value) = parsed {
            if !traits.contains(&trait_value) {
                traits.push(trait_value);
            }
        }
    }
    traits
}

fn normalize_options(items: Vec<ProviderModelOption>) -> Vec<ProviderModelOption> {
    let mut seen = HashSet::new();
    let mut options: Vec<ProviderModelOption> = items
        .into_iter()
        .filter_map(|item| {
            let id = item.id.trim().to_owned();
            if id.is_empty() || !seen.insert(id.clone()) {
                return None;
            }
            let display_name = item.display_name.filter(|label| label != &id);
            Some(ProviderModelOption {
                id,
                display_name,
                kind: item.kind,
                traits: item.traits,
            })
        })
        .collect();
    options.sort_by(|left, right| left.id.cmp(&right.id));
    options.truncate(MAX_RETURNED_MODELS);
    options
}

fn clean_display_name(value: Option<String>) -> Option<String> {
    value
        .map(|text| text.trim().to_owned())
        .filter(|text| !text.is_empty())
}

fn format_http_error(status: u16, bytes: &[u8]) -> String {
    if let Ok(value) = serde_json::from_slice::<serde_json::Value>(bytes) {
        let message = value
            .get("error")
            .and_then(|err| err.get("message").and_then(serde_json::Value::as_str))
            .or_else(|| value.get("message").and_then(serde_json::Value::as_str));
        if let Some(message) = message.map(str::trim).filter(|text| !text.is_empty()) {
            return format!("HTTP {status}: {message}");
        }
    }
    format!("Provider returned HTTP {status} while listing models")
}

#[cfg(test)]
#[path = "tests/models.rs"]
mod tests;
