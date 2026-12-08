use super::super::{
    contracts::{McpConnection, McpConnectionCatalog},
    database, ExtensionState,
};
use crate::foundation::app_error::{AppError, AppResult};
use tauri::{AppHandle, Manager};

#[tauri::command]
pub async fn create_mcp_connection(
    app: AppHandle,
    connector_id: String,
    name: String,
) -> AppResult<McpConnection> {
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    let pool = database::pool(&app).await?;
    let connector = super::super::connectors::definitions::load(&pool, &connector_id).await?;
    if connector.plugin_id.is_some() {
        return Err(AppError::invalid("plugin-connections-owned-by-package"));
    }
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    let connection = super::connections::create_on(&mut tx, connector_id, name).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(connection)
}

#[tauri::command]
pub async fn update_mcp_connection(
    app: AppHandle,
    connection: McpConnection,
) -> AppResult<McpConnection> {
    update_mcp_connection_impl(app, connection).await
}

async fn update_mcp_connection_impl(
    app: AppHandle,
    mut connection: McpConnection,
) -> AppResult<McpConnection> {
    if connection.name.trim().is_empty() {
        return Err(AppError::invalid("mcp-connection-name-required"));
    }
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    let pool = database::pool(&app).await?;
    let old = super::connections::load(&pool, &connection.id).await?;
    if connection.connector_id != old.connector_id {
        return Err(AppError::invalid(
            "mcp-connection-service-binding-is-immutable",
        ));
    }
    let connector =
        super::super::connectors::definitions::load(&pool, &connection.connector_id).await?;
    if connector.plugin_id.is_some() && connection.enabled != old.enabled {
        return Err(AppError::invalid("plugin-activation-owned-by-package"));
    }
    if connector.plugin_id.is_some() {
        connection.enabled = old.enabled;
    }
    let standalone_enabled = connection.enabled && connector.plugin_id.is_none();
    if standalone_enabled {
        connector.configured_endpoint()?;
    }
    // Enabling a connection requires its service to be connected; the authorization is the
    // connector's, so there is nothing here for the user to pick.
    if standalone_enabled {
        match super::super::connectors::accounts::of_connector(&pool, &connection.connector_id)
            .await?
        {
            Some(account) => {
                super::super::connectors::accounts::validate_binding(&connector, &account)?
            }
            None if matches!(
                connector.authorization,
                super::super::contracts::ConnectorAuthorization::None
            ) => {}
            None => return Err(AppError::invalid("connector-not-connected")),
        }
    }
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    super::connections::require_revision_on(&mut tx, &connection.id, &connection.revision).await?;
    connection.revision = uuid::Uuid::new_v4().to_string();
    sqlx::query("UPDATE connections SET document=$1 WHERE id=$2")
        .bind(sqlx::types::Json(&connection))
        .bind(&connection.id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    tx.commit().await.map_err(|error| error.to_string())?;
    super::sessions::revoke_connection(&app, &connection.id).await;
    Ok(connection)
}

#[tauri::command]
pub async fn list_mcp_connections(app: AppHandle) -> AppResult<Vec<McpConnection>> {
    super::super::plugins::reconcile_bundled_plugins(&app).await?;
    super::connections::list(&database::pool(&app).await?)
        .await
        .map_err(AppError::from)
}

#[tauri::command]
pub async fn check_mcp_connection(
    app: AppHandle,
    connection_id: String,
) -> AppResult<McpConnectionCatalog> {
    let pool = database::pool(&app).await?;
    let connection = super::connections::load(&pool, &connection_id).await?;
    let connector =
        super::super::connectors::definitions::load(&pool, &connection.connector_id).await?;
    super::sessions::with_inspection(&app, &connection, &connector, |session| async move {
        super::catalog::read(&session.service).await
    })
    .await
    .map_err(AppError::from)
}

#[tauri::command]
pub async fn delete_mcp_connection(
    app: AppHandle,
    connection_id: String,
    revision: String,
) -> AppResult<()> {
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    let pool = database::pool(&app).await?;
    let connection = super::connections::load(&pool, &connection_id).await?;
    let connector =
        super::super::connectors::definitions::load(&pool, &connection.connector_id).await?;
    if connector.plugin_id.is_some() {
        return Err(AppError::invalid("plugin-connections-owned-by-package"));
    }
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    super::connections::require_revision_on(&mut tx, &connection_id, &revision).await?;
    sqlx::query("DELETE FROM connections WHERE id=$1")
        .bind(&connection_id)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    tx.commit().await.map_err(|error| error.to_string())?;
    super::sessions::revoke_connection(&app, &connection_id).await;
    Ok(())
}
