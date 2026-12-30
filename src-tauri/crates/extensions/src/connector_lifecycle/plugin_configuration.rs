use super::super::{
    connectors::definitions,
    contracts::{ConnectorDefinition, ExtensionChange, PluginConnectorConfiguration},
    database, mcp, plugins,
};
use super::cleanup;
use crate::ExtensionRuntime;
use knovum_foundation::app_error::{AppError, AppResult};
pub async fn configure_plugin_connector(
    app: ExtensionRuntime,
    connector_id: String,
    revision: String,
    configuration: PluginConnectorConfiguration,
) -> AppResult<ExtensionChange<ConnectorDefinition>> {
    configure_plugin_connector_impl(app, connector_id, revision, configuration).await
}

async fn configure_plugin_connector_impl(
    app: ExtensionRuntime,
    connector_id: String,
    revision: String,
    configuration: PluginConnectorConfiguration,
) -> AppResult<ExtensionChange<ConnectorDefinition>> {
    let state = app.state();
    let _guard = state.content_lock.lock().await;
    let pool = database::pool(&app).await?;
    let previous = definitions::load(&pool, &connector_id).await?;
    if previous.revision != revision {
        return Err(AppError::invalid(
            "connector-definition-changed-refresh-before-saving",
        ));
    }
    let plugin_id = previous
        .plugin_id
        .as_ref()
        .ok_or("connector-not-owned-by-plugin")?;
    let plugin = plugins::load(&pool, plugin_id).await?;
    let declaration = plugin
        .revision
        .connectors
        .iter()
        .find(|declaration| Some(&declaration.component_name) == previous.component_name.as_ref())
        .ok_or("plugin-connector-component-unavailable")?;
    let endpoint = plugins::process_configuration::configure_endpoint(
        &app,
        &plugin,
        declaration,
        &configuration,
    )?;
    let mut definition = previous.clone();
    definition.endpoint = Some(endpoint);
    definition.revision = uuid::Uuid::new_v4().to_string();
    let mut tx = knovum_sqlite::begin_write(&pool)
        .await
        .map_err(|error| error.to_string())?;
    definitions::replace_on(&mut tx, &definition, Some(&previous)).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    mcp::sessions::revoke_connector(&app, &connector_id).await;
    Ok(ExtensionChange::committed(
        definition,
        [cleanup::collect(&app).await],
    ))
}
