use std::time::{Duration, Instant};

use serde::Serialize;

use crate::{registry, settings, transport, AiRuntime};
use knovum_foundation::app_error::{AppError, AppErrorCode};

const REACHABILITY_TIMEOUT: Duration = Duration::from_secs(10);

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
/// back to credential + endpoint reachability probing for media-only protocols (e.g. Kling).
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

    transport::validate_endpoint(&connection.base_url)?;
    if !registry::is_local(&connection.provider) {
        let secret_key = format!("integrations.ai.connections.{connection_id}.api-key");
        let secret = crate::host::read_secret(&secret_key)
            .await
            .map_err(AppError::internal)?;
        if secret.as_deref().is_none_or(|value| value.trim().is_empty()) {
            return Err(AppError::new(
                AppErrorCode::NotConfigured,
                "API key is not configured for this connection",
            ));
        }
    }

    let client = transport::http_client();
    client
        .head(&connection.base_url)
        .timeout(REACHABILITY_TIMEOUT)
        .send()
        .await
        .map_err(|error| {
            AppError::new(
                AppErrorCode::ProviderRequestFailed,
                format!("Could not reach endpoint: {}", error.without_url()),
            )
        })?;

    let latency_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    Ok(ProviderConnectionProbe {
        reachable: true,
        latency_ms,
        model_count: 0,
    })
}
