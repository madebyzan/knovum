use super::super::{
    connectors::definitions,
    contracts::{ConnectorDefinition, ExtensionChange, McpConnection},
    database, mcp,
};
use crate::ExtensionRuntime;
use knovum_foundation::app_error::AppResult;
use sqlx::SqlitePool;
pub async fn create_mcp_server(
    app: ExtensionRuntime,
    definition: ConnectorDefinition,
) -> AppResult<ExtensionChange<McpConnection>> {
    let state = app.state();
    let _guard = state.content_lock.lock().await;
    let connection = create(&database::pool(&app).await?, definition).await?;
    Ok(ExtensionChange::committed(connection, []))
}

async fn create(
    pool: &SqlitePool,
    mut definition: ConnectorDefinition,
) -> Result<McpConnection, String> {
    super::definitions::validate(&definition)?;
    super::definitions::initialize(&mut definition);
    let mut tx = knovum_sqlite::begin_write(pool)
        .await
        .map_err(|error| error.to_string())?;
    definitions::replace_on(&mut tx, &definition, None).await?;
    let connection = mcp::connections::create_on(&mut tx, definition.id, definition.name).await?;
    tx.commit().await.map_err(|error| error.to_string())?;
    Ok(connection)
}

#[cfg(test)]
#[path = "../connectors/tests/server_creation.rs"]
mod tests;
