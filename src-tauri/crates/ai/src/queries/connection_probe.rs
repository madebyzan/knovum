use std::time::Instant;

use serde::Serialize;

use crate::AiRuntime;
use knovum_foundation::app_error::AppError;

#[derive(Clone, Debug, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ProviderConnectionProbe {
    pub reachable: bool,
    pub latency_ms: u64,
    pub model_count: u32,
}

/// Tests connectivity and credential validity against an existing AI connection and measures
/// round-trip latency using the provider's model listing endpoint.
pub async fn probe_provider_connection(
    app: AiRuntime,
    connection_id: String,
) -> Result<ProviderConnectionProbe, AppError> {
    let started = Instant::now();
    let models = super::models::fetch_provider_models(app, connection_id).await?;
    let latency_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    Ok(ProviderConnectionProbe {
        reachable: true,
        latency_ms,
        model_count: u32::try_from(models.len()).unwrap_or(u32::MAX),
    })
}
