use knovum_extensions::{
    availability,
    contracts::{
        AgentExtensionAvailability, McpConnection, McpConnectionCatalog, McpResourceContent,
        McpResourceSelection,
    },
    mcp::browsing,
    mcp_operations as domain,
};
use knovum_foundation::app_error::AppResult;
use serde_json::Value;
use tauri::AppHandle;

use super::super::runtime;

#[tauri::command]
pub async fn get_availability(app: AppHandle) -> AppResult<AgentExtensionAvailability> {
    availability::get_availability(runtime(&app)).await
}

#[tauri::command]
pub async fn create_mcp_connection(
    app: AppHandle,
    connector_id: String,
    name: String,
) -> AppResult<McpConnection> {
    domain::create_mcp_connection(runtime(&app), connector_id, name).await
}

#[tauri::command]
pub async fn update_mcp_connection(
    app: AppHandle,
    connection: McpConnection,
) -> AppResult<McpConnection> {
    domain::update_mcp_connection(runtime(&app), connection).await
}

#[tauri::command]
pub async fn list_mcp_connections(app: AppHandle) -> AppResult<Vec<McpConnection>> {
    domain::list_mcp_connections(runtime(&app)).await
}

#[tauri::command]
pub async fn check_mcp_connection(
    app: AppHandle,
    connection_id: String,
) -> AppResult<McpConnectionCatalog> {
    domain::check_mcp_connection(runtime(&app), connection_id).await
}

#[tauri::command]
pub async fn delete_mcp_connection(
    app: AppHandle,
    connection_id: String,
    revision: String,
) -> AppResult<()> {
    domain::delete_mcp_connection(runtime(&app), connection_id, revision).await
}

#[tauri::command]
pub async fn read_mcp_resource(
    app: AppHandle,
    connection_id: String,
    revision: String,
    catalog_digest: String,
    selection: McpResourceSelection,
) -> AppResult<McpResourceContent> {
    browsing::read_mcp_resource(
        runtime(&app),
        connection_id,
        revision,
        catalog_digest,
        selection,
    )
    .await
}

#[tauri::command]
pub async fn get_mcp_prompt(
    app: AppHandle,
    connection_id: String,
    revision: String,
    catalog_digest: String,
    name: String,
    arguments: serde_json::Map<String, Value>,
) -> AppResult<Value> {
    browsing::get_mcp_prompt(
        runtime(&app),
        connection_id,
        revision,
        catalog_digest,
        name,
        arguments,
    )
    .await
}
