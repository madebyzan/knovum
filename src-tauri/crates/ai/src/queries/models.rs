use std::{collections::HashSet, time::Duration};

use crate::AiRuntime;
use serde::{Deserialize, Serialize};

use crate::{
    contracts::ProviderKind,
    transport::{http_client, response, validate_endpoint},
};
use knovum_foundation_core::app_error::{AppError, AppResult};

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
    #[serde(default)]
    display_name: Option<String>,
    #[serde(default)]
    name: Option<String>,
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
    if matches!(connection.provider, ProviderKind::Kling) {
        return Err(AppError::unsupported(
            "Kling AI does not expose a model listing endpoint",
        ));
    }
    let endpoint_url = validate_endpoint(&connection.base_url)?;
    let secret_key = format!("integrations.ai.connections.{connection_id}.api-key");
    let api_key = resolve_listing_key(connection.provider, &secret_key).await?;
    let url = models_endpoint(connection.provider, &connection.base_url);
    let client = listing_client(&endpoint_url)?;
    let mut request = client.get(&url).timeout(MODEL_LIST_TIMEOUT);
    request = apply_auth(request, connection.provider, api_key.as_deref());
    let raw = request.send().await.map_err(|error| {
        AppError::new(
            knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
            format_transport_error(connection.provider, error),
        )
    })?;
    let status = raw.status();
    let bytes = response::read_bytes(raw, MAX_MODEL_LIST_BYTES).await?;
    if !status.is_success() {
        return Err(AppError::new(
            knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
            format_http_error(status.as_u16(), &bytes),
        ));
    }
    parse_models(connection.provider, &bytes)
}

fn listing_client(endpoint: &reqwest::Url) -> AppResult<reqwest::Client> {
    if is_loopback(endpoint) {
        return reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(MODEL_LIST_TIMEOUT)
            .build()
            .map_err(|error| AppError::internal(error.to_string()));
    }
    Ok(http_client().clone())
}

fn is_loopback(url: &reqwest::Url) -> bool {
    match url.host() {
        Some(url::Host::Domain(host)) => host.eq_ignore_ascii_case("localhost"),
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
}

fn format_transport_error(provider: ProviderKind, error: reqwest::Error) -> String {
    if error.is_timeout() {
        return "Timed out while fetching models. Check your network connection or enter the model ID manually."
            .to_owned();
    }
    if error.is_connect() {
        return if matches!(provider, ProviderKind::Ollama | ProviderKind::LmStudio) {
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

async fn resolve_listing_key(
    provider: ProviderKind,
    secret_key: &str,
) -> AppResult<Option<String>> {
    let is_local = matches!(provider, ProviderKind::Ollama | ProviderKind::LmStudio);
    let secret = crate::host::read_secret(secret_key)
        .await
        .map_err(|error| {
            AppError::new(
                knovum_foundation_core::app_error::AppErrorCode::ProviderRequestFailed,
                error.to_string(),
            )
        })?;
    match secret.filter(|value| !value.trim().is_empty()) {
        Some(value) => Ok(Some(value)),
        None if is_local => Ok(None),
        None => Err(AppError::not_configured(format!(
            "API key is missing for provider '{}'.",
            provider.as_str()
        ))),
    }
}

fn models_endpoint(provider: ProviderKind, base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    match provider {
        ProviderKind::Anthropic => {
            if trimmed.ends_with("/v1") {
                format!("{trimmed}/models")
            } else {
                format!("{trimmed}/v1/models")
            }
        }
        ProviderKind::Ollama => {
            let root = trimmed.strip_suffix("/v1").unwrap_or(trimmed);
            format!("{root}/api/tags")
        }
        _ => format!("{trimmed}/models"),
    }
}

fn apply_auth(
    request: reqwest::RequestBuilder,
    provider: ProviderKind,
    api_key: Option<&str>,
) -> reqwest::RequestBuilder {
    let Some(key) = api_key else {
        return request;
    };
    match provider {
        ProviderKind::Anthropic => request
            .header("x-api-key", key)
            .header("anthropic-version", ANTHROPIC_VERSION),
        ProviderKind::Gemini => request.header("x-goog-api-key", key),
        ProviderKind::Ollama => request,
        _ => request.bearer_auth(key),
    }
}

fn parse_models(provider: ProviderKind, bytes: &[u8]) -> AppResult<Vec<ProviderModelOption>> {
    let parsed: Vec<ProviderModelOption> = match provider {
        ProviderKind::Gemini => {
            let envelope: GeminiModelsEnvelope =
                serde_json::from_slice(bytes).map_err(|error| {
                    AppError::new(
                        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
                        error.to_string(),
                    )
                })?;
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
                    }
                })
                .collect()
        }
        ProviderKind::Ollama => {
            let envelope: OllamaTagsEnvelope = serde_json::from_slice(bytes).map_err(|error| {
                AppError::new(
                    knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
                    error.to_string(),
                )
            })?;
            envelope
                .models
                .into_iter()
                .map(|entry| ProviderModelOption {
                    id: entry.name,
                    display_name: None,
                })
                .collect()
        }
        _ => {
            let envelope: OpenAiModelsEnvelope =
                serde_json::from_slice(bytes).map_err(|error| {
                    AppError::new(
                        knovum_foundation_core::app_error::AppErrorCode::InvalidResponse,
                        error.to_string(),
                    )
                })?;
            let entries = match envelope {
                OpenAiModelsEnvelope::Wrapped { data } => data,
                OpenAiModelsEnvelope::Direct(items) => items,
            };
            entries
                .into_iter()
                .map(|entry| ProviderModelOption {
                    id: entry.id,
                    display_name: clean_display_name(entry.display_name.or(entry.name)),
                })
                .collect()
        }
    };
    Ok(normalize_options(parsed))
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
            Some(ProviderModelOption { id, display_name })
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
