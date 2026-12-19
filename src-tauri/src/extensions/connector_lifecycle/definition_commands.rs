use super::super::{
    connector_requirements,
    connectors::{cleanup, definitions},
    contracts::{ConnectorDefinition, ExtensionChange},
    database, mcp, plugin_lifecycle, ExtensionState,
};
use crate::foundation::app_error::{AppError, AppResult};
use tauri::{AppHandle, Manager};

#[tauri::command]
pub async fn list_connector_definitions(app: AppHandle) -> AppResult<Vec<ConnectorDefinition>> {
    plugin_lifecycle::reconcile_bundled_plugins(&app).await?;
    definitions::list(&database::pool(&app).await?)
        .await
        .map_err(AppError::from)
}

pub(super) fn validate(definition: &ConnectorDefinition) -> Result<(), String> {
    if definition.name.trim().is_empty() {
        return Err("connector-name-required".into());
    }
    connector_requirements::validate_access(
        definition.configured_endpoint()?,
        &definition.authorization,
    )
}

#[tauri::command]
pub async fn update_connector_definition(
    app: AppHandle,
    mut definition: ConnectorDefinition,
) -> AppResult<ExtensionChange<ConnectorDefinition>> {
    validate(&definition)?;
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    let pool = database::pool(&app).await?;
    let old = definitions::load(&pool, &definition.id).await?;
    if old.plugin_id.is_some() {
        return Err(AppError::invalid(
            "plugin-connector-definition-owned-by-plugin",
        ));
    }
    if old.revision != definition.revision {
        return Err(AppError::invalid(
            "connector-definition-changed-refresh-before-saving",
        ));
    }
    definition.plugin_id = None;
    definition.component_name = None;
    definition.revision = uuid::Uuid::new_v4().to_string();
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    definitions::replace_on(&mut tx, &definition, Some(&old)).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    mcp::sessions::revoke_connector(&app, &definition.id).await;
    Ok(ExtensionChange::committed(
        definition,
        [cleanup::collect(&app).await],
    ))
}

#[tauri::command]
pub async fn delete_connector_definition(
    app: AppHandle,
    connector_id: String,
    revision: String,
) -> AppResult<ExtensionChange<()>> {
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    let pool = database::pool(&app).await?;
    let definition = definitions::load(&pool, &connector_id).await?;
    if definition.plugin_id.is_some() {
        return Err(AppError::invalid(
            "plugin-connector-definition-owned-by-plugin",
        ));
    }
    if definition.revision != revision {
        return Err(AppError::invalid(
            "connector-definition-changed-refresh-before-saving",
        ));
    }
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    definitions::delete_on(&mut tx, &connector_id).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    mcp::sessions::revoke_connector(&app, &connector_id).await;
    Ok(ExtensionChange::committed(
        (),
        [cleanup::collect(&app).await],
    ))
}

pub(super) fn initialize(definition: &mut ConnectorDefinition) {
    definition.id = uuid::Uuid::new_v4().to_string();
    definition.revision = uuid::Uuid::new_v4().to_string();
    definition.plugin_id = None;
    definition.component_name = None;
}
