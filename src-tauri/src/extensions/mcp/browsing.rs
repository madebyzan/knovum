use super::super::{
    content,
    contracts::{McpResourceContent, McpResourceSelection},
    database,
};
use crate::foundation::app_error::{AppError, AppResult};
use rmcp::model::{GetPromptRequestParams, ReadResourceRequestParams};
use serde_json::Value;
use tauri::AppHandle;

pub(crate) async fn read_resource(
    app: &AppHandle,
    connection_id: &str,
    revision: &str,
    catalog_digest: &str,
    selection: &McpResourceSelection,
) -> Result<McpResourceContent, String> {
    let connection = super::connections::load(&database::pool(app).await?, connection_id).await?;
    if connection.revision != revision {
        return Err("mcp-browse-connection-revised".into());
    }
    super::connections::require_current(app, &connection).await?;
    let connector = super::super::connectors::definitions::load(
        &database::pool(app).await?,
        &connection.connector_id,
    )
    .await?;
    let connection = &connection;
    super::sessions::with_inspection(app, connection, &connector, |session| async move {
        let catalog = super::catalog::read(&session.service).await?;
        if catalog.digest != catalog_digest {
            return Err("mcp-browse-catalog-revised".into());
        }
        let uri = match selection {
            McpResourceSelection::Resource { uri } => {
                if !catalog
                    .resources
                    .iter()
                    .any(|resource| &resource.uri == uri)
                {
                    return Err("mcp-resource-not-in-catalog".into());
                }
                uri.clone()
            }
            McpResourceSelection::Template { selection } => {
                crate::extensions::mcp_protocol::resource_selection::expand(&catalog, selection)?
            }
        };
        super::connections::require_current(app, connection).await?;
        let response = tokio::time::timeout(
            std::time::Duration::from_secs(120),
            session
                .service
                .read_resource(ReadResourceRequestParams::new(uri.clone())),
        )
        .await
        .map_err(|_| "mcp-resource-read-timeout")?
        .map_err(|_| "mcp-resource-read-failed")?;
        let encoded = serde_json::to_vec(&response).map_err(|error| error.to_string())?;
        if encoded.len() > 8 * 1024 * 1024 {
            return Err("mcp-resource-content-exceeds-8-mib".into());
        }
        let contents = response.contents;
        Ok(McpResourceContent {
            connection_id: connection_id.into(),
            connection_revision: revision.into(),
            catalog_digest: catalog_digest.into(),
            uri,
            contents,
            digest: content::digest(&encoded),
        })
    })
    .await
}

#[tauri::command]
pub async fn read_mcp_resource(
    app: AppHandle,
    connection_id: String,
    revision: String,
    catalog_digest: String,
    selection: McpResourceSelection,
) -> AppResult<McpResourceContent> {
    read_resource(&app, &connection_id, &revision, &catalog_digest, &selection)
        .await
        .map_err(AppError::from)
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
    get_mcp_prompt_impl(
        app,
        connection_id,
        revision,
        catalog_digest,
        name,
        arguments,
    )
    .await
}

async fn get_mcp_prompt_impl(
    app: AppHandle,
    connection_id: String,
    revision: String,
    catalog_digest: String,
    name: String,
    arguments: serde_json::Map<String, Value>,
) -> AppResult<Value> {
    let connection = super::connections::load(&database::pool(&app).await?, &connection_id).await?;
    if connection.revision != revision {
        return Err(AppError::invalid("mcp-browse-connection-revised"));
    }
    super::connections::require_current(&app, &connection).await?;
    let connector = super::super::connectors::definitions::load(
        &database::pool(&app).await?,
        &connection.connector_id,
    )
    .await?;
    let connection = &connection;
    let app = &app;
    super::sessions::with_inspection(app, connection, &connector, |session| async move {
        let catalog = super::catalog::read(&session.service).await?;
        if catalog.digest != catalog_digest
            || !catalog.prompts.iter().any(|prompt| prompt.name == name)
        {
            return Err("mcp-browse-prompt-not-in-reviewed-catalog".into());
        }
        let schema = crate::extensions::mcp_protocol::resource_selection::prompt_schema(
            &catalog,
            std::slice::from_ref(&name),
        );
        jsonschema::validator_for(&schema)
            .map_err(|error| error.to_string())?
            .validate(&serde_json::json!({"name":name,"arguments":arguments}))
            .map_err(|error| error.to_string())?;
        super::connections::require_current(app, connection).await?;
        let response = tokio::time::timeout(
            std::time::Duration::from_secs(120),
            session
                .service
                .get_prompt(GetPromptRequestParams::new(name).with_arguments(arguments)),
        )
        .await
        .map_err(|_| "mcp-prompt-read-timeout")?
        .map_err(|_| "mcp-prompt-read-failed")?;
        if serde_json::to_vec(&response)
            .map_err(|error| error.to_string())?
            .len()
            > 8 * 1024 * 1024
        {
            return Err("mcp-prompt-content-exceeds-8-mib".into());
        }
        serde_json::to_value(response).map_err(|error| error.to_string())
    })
    .await
    .map_err(AppError::from)
}
