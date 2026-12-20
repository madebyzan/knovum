use std::collections::BTreeMap;

use knovum_extensions::{
    connector_lifecycle::{accounts, definitions, plugin_configuration, server_creation},
    contracts::{
        ConnectorAccount, ConnectorDefinition, ExtensionChange, McpConnection,
        PluginConnectorConfiguration,
    },
};
use knovum_foundation::app_error::AppResult;
use tauri::AppHandle;

use super::super::runtime;

#[tauri::command]
pub async fn create_mcp_server(
    app: AppHandle,
    definition: ConnectorDefinition,
) -> AppResult<ExtensionChange<McpConnection>> {
    server_creation::create_mcp_server(runtime(&app), definition).await
}

#[tauri::command]
pub async fn list_connector_accounts(app: AppHandle) -> AppResult<Vec<ConnectorAccount>> {
    accounts::list_connector_accounts(runtime(&app)).await
}

#[tauri::command]
pub async fn list_connector_definitions(app: AppHandle) -> AppResult<Vec<ConnectorDefinition>> {
    definitions::list_connector_definitions(runtime(&app)).await
}

#[tauri::command]
pub async fn update_connector_definition(
    app: AppHandle,
    definition: ConnectorDefinition,
) -> AppResult<ExtensionChange<ConnectorDefinition>> {
    definitions::update_connector_definition(runtime(&app), definition).await
}

#[tauri::command]
pub async fn delete_connector_definition(
    app: AppHandle,
    connector_id: String,
    revision: String,
) -> AppResult<ExtensionChange<()>> {
    definitions::delete_connector_definition(runtime(&app), connector_id, revision).await
}

#[tauri::command]
pub async fn configure_plugin_connector(
    app: AppHandle,
    connector_id: String,
    revision: String,
    configuration: PluginConnectorConfiguration,
) -> AppResult<ExtensionChange<ConnectorDefinition>> {
    plugin_configuration::configure_plugin_connector(
        runtime(&app),
        connector_id,
        revision,
        configuration,
    )
    .await
}

#[tauri::command]
pub async fn connect_account(
    app: AppHandle,
    connector_id: String,
    secret_fields: BTreeMap<String, String>,
) -> AppResult<ConnectorAccount> {
    accounts::connect_account(runtime(&app), connector_id, secret_fields).await
}

#[tauri::command]
pub async fn cancel_connector_authorization(app: AppHandle, connector_id: String) -> AppResult<()> {
    accounts::cancel_connector_authorization(runtime(&app), connector_id).await
}

#[tauri::command]
pub async fn disconnect_account(app: AppHandle, connector_id: String) -> AppResult<()> {
    accounts::disconnect_account(runtime(&app), connector_id).await
}
