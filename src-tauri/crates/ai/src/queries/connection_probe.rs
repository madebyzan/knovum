use std::time::{Duration, Instant};

use serde::Serialize;

use crate::{
    registry::{self, AuthScheme},
    settings, transport, AiRuntime,
};
use knovum_foundation::app_error::{AppError, AppErrorCode};

const REACHABILITY_TIMEOUT: Duration = Duration::from_secs(10);
const ANTHROPIC_VERSION: &str = "2023-06-01";

#[derive(Clone, Debug, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ProviderConnectionProbe {
    pub reachable: bool,
    pub latency_ms: u64,
    pub model_count: u32,
}

/// Tests connectivity and credential validity against an existing AI connection and measures
/// round-trip latency. Uses model listing when supported by the provider protocol, and falls
/// back to authenticated reachability probing for media-only protocols.
pub async fn probe_provider_connection(
    app: AiRuntime,
    connection_id: String,
) -> Result<ProviderConnectionProbe, AppError> {
    let connection = settings::load_connection(&app, &connection_id)?;
    let started = Instant::now();

    if registry::supports_model_listing(&connection.provider) {
        let models = super::models::fetch_provider_models(app, connection_id).await?;
        let latency_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
        return Ok(ProviderConnectionProbe {
            reachable: true,
            latency_ms,
            model_count: u32::try_from(models.len()).unwrap_or(u32::MAX),
        });
    }

    let endpoint_url = transport::validate_endpoint(&connection.base_url)?;
    let profile = registry::listing_profile(&connection.provider);
    let api_key = if profile.is_local {
        None
    } else {
        let secret_key = format!("integrations.ai.connections.{connection_id}.api-key");
        let secret = crate::host::read_secret(&secret_key)
            .await
            .map_err(AppError::internal)?;
        let value = secret.filter(|v| !v.trim().is_empty()).ok_or_else(|| {
            AppError::new(
                AppErrorCode::NotConfigured,
                "API key is not configured for this connection",
            )
        })?;
        Some(value)
    };

    let client = if transport::is_loopback_url(&endpoint_url) {
        reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(REACHABILITY_TIMEOUT)
            .build()
            .map_err(|error| AppError::internal(error.to_string()))?
    } else {
        transport::http_client().clone()
    };

    let mut request = client.head(endpoint_url).timeout(REACHABILITY_TIMEOUT);
    if let Some(key) = api_key.as_deref() {
        request = match profile.auth_scheme {
            AuthScheme::AnthropicApiKey => request
                .header("x-api-key", key)
                .header("anthropic-version", ANTHROPIC_VERSION),
            AuthScheme::GeminiApiKey => request.header("x-goog-api-key", key),
            AuthScheme::None => request,
            AuthScheme::Bearer => request.bearer_auth(key),
        };
    }

    let response = request.send().await.map_err(|error| {
        AppError::new(
            AppErrorCode::ProviderRequestFailed,
            format!("Could not reach endpoint: {}", error.without_url()),
        )
    })?;

    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return Err(AppError::new(
            AppErrorCode::ProviderRequestFailed,
            format!("Provider rejected credentials (HTTP {})", status.as_u16()),
        ));
    }
    if status.is_server_error() {
        return Err(AppError::new(
            AppErrorCode::ProviderRequestFailed,
            format!("Provider endpoint returned HTTP {}", status.as_u16()),
        ));
    }

    let latency_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    Ok(ProviderConnectionProbe {
        reachable: true,
        latency_ms,
        model_count: 0,
    })
}
