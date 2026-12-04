use std::collections::HashMap;

use tauri::{AppHandle, Manager};
use tokio_util::sync::CancellationToken;

use super::{
    apply,
    contracts::{McpClientAccess, McpClientConsent, McpClientConsentDecision, McpConnectedClient},
    desktop::DesktopBridge,
    load_settings, server,
    store::{self, Settings},
    ClientAccessState,
};
use crate::{foundation::app_error::AppError, spaces::db};

const MIN_PORT: u16 = 1024;

#[tauri::command]
pub async fn get_mcp_client_access(app: AppHandle) -> Result<McpClientAccess, AppError> {
    Ok(snapshot(&app).await?)
}

#[tauri::command]
pub async fn update_mcp_client_access(
    app: AppHandle,
    enabled: bool,
    port: u16,
) -> Result<McpClientAccess, AppError> {
    if port < MIN_PORT {
        return Err(AppError::new(
            "mcp_client_port_invalid",
            format!("Choose a port from {MIN_PORT} to 65535"),
        ));
    }
    let settings = Settings { enabled, port };
    store::save_settings(crate::secrets::database().await?, settings).await?;
    apply(&app, settings).await;
    Ok(snapshot(&app).await?)
}

#[tauri::command]
pub async fn revoke_mcp_client(app: AppHandle, authorization_id: String) -> Result<(), AppError> {
    let state = app.state::<ClientAccessState>();
    let listener = state.0.lock().await;
    if let Some(running) = &listener.running {
        return Ok(running.server.revoke(&authorization_id).await?);
    }
    let bridge = DesktopBridge::new(app.clone(), CancellationToken::new());
    let pool = crate::secrets::database().await?;
    Ok(server::revoke(pool, &bridge, &authorization_id).await?)
}

#[tauri::command]
pub async fn list_mcp_client_consents(app: AppHandle) -> Result<Vec<McpClientConsent>, AppError> {
    let state = app.state::<ClientAccessState>();
    let listener = state.0.lock().await;
    Ok(listener
        .running
        .as_ref()
        .map(|running| running.server.consents.list())
        .unwrap_or_default())
}

#[tauri::command]
pub async fn decide_mcp_client_consent(
    app: AppHandle,
    consent_id: String,
    decision: McpClientConsentDecision,
) -> Result<(), AppError> {
    let state = app.state::<ClientAccessState>();
    let listener = state.0.lock().await;
    let running = listener
        .running
        .as_ref()
        .ok_or_else(|| AppError::new("mcp_client_access_off", "MCP client access is turned off"))?;
    Ok(running.server.consents.decide(&consent_id, decision)?)
}

async fn snapshot(app: &AppHandle) -> Result<McpClientAccess, String> {
    let settings = load_settings().await?;
    let authorizations = store::list_authorizations(crate::secrets::database().await?).await?;
    let titles = space_titles(app).await?;
    let clients = authorizations
        .into_iter()
        .map(|authorization| McpConnectedClient {
            space_title: titles.get(&authorization.space_id).cloned(),
            authorization_id: authorization.id,
            client_name: authorization.client_name,
            space_id: authorization.space_id,
            can_write: authorization.can_write,
            created_at: authorization.created_at,
            last_used_at: authorization.last_used_at,
        })
        .collect();
    let state = app.state::<ClientAccessState>();
    let listener = state.0.lock().await;
    Ok(McpClientAccess {
        enabled: settings.enabled,
        port: settings.port,
        endpoint: format!(
            "http://{}:{}{}",
            super::super::transport::MCP_HOST,
            settings.port,
            super::super::transport::MCP_PATH
        ),
        listening: listener.running.is_some(),
        listen_error: listener.error.clone(),
        clients,
    })
}

async fn space_titles(app: &AppHandle) -> Result<HashMap<String, String>, String> {
    let rows: Vec<(String, String)> = sqlx::query_as("SELECT id,title FROM spaces")
        .fetch_all(db::pool(app).await?)
        .await
        .map_err(db::sql_error)?;
    Ok(rows.into_iter().collect())
}
