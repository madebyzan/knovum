use std::time::Duration;

use knovum_foundation::cloud;
use serde::Serialize;
use uuid::Uuid;

const TRAFFIC_EVENTS_PATH: &str = "/v1/traffic/events";
const ANALYTICS_TIMEOUT: Duration = Duration::from_secs(4);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopTrafficEvent {
    surface: &'static str,
    event_name: &'static str,
    install_id: String,
    app_version: &'static str,
    platform: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    locale: Option<String>,
}

async fn send_app_started_event(
    installation_id: Uuid,
    locale: Option<String>,
) -> Result<&'static str, String> {
    let (client, endpoint) =
        knovum_outbound_http::cloud::validate_cloud_url(&cloud::api_endpoint(TRAFFIC_EVENTS_PATH))?;

    let event = DesktopTrafficEvent {
        surface: "desktop",
        event_name: "app_started",
        install_id: installation_id.to_string(),
        app_version: env!("CARGO_PKG_VERSION"),
        platform: cloud::desktop_platform(),
        locale: locale
            .map(|value| value.trim().chars().take(16).collect::<String>())
            .filter(|value| !value.is_empty()),
    };
    let response = match client
        .post(endpoint)
        .timeout(ANALYTICS_TIMEOUT)
        .json(&event)
        .send()
        .await
    {
        Ok(response) => response,
        Err(_) => return Ok("unavailable"),
    };

    Ok(if response.status().is_success() {
        "sent"
    } else {
        "unavailable"
    })
}

#[tauri::command]
pub async fn track_app_started(
    installation_id: String,
    locale: Option<String>,
) -> Result<String, String> {
    let installation_id = Uuid::parse_str(&installation_id)
        .map_err(|_| "Invalid analytics installation identifier".to_string())?;
    send_app_started_event(installation_id, locale)
        .await
        .map(str::to_owned)
}
