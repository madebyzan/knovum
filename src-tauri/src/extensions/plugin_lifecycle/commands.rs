use super::super::{
    contracts::{
        PluginInspection, PluginInstallation, PluginOperationStage, PluginPublication,
        PluginSource, PluginUpdatePreview,
    },
    database, plugin_packages,
    plugins::{self, operations::PluginOperation, sources},
    ExtensionState,
};
use super::installation;
use crate::foundation::app_error::{AppError, AppResult};
use tauri::{ipc::Channel, AppHandle, Manager};

#[tauri::command]
pub async fn inspect_plugin_source(
    app: AppHandle,
    source: PluginSource,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<PluginInspection> {
    let operation =
        PluginOperation::begin(&job_id, on_stage, &app.state::<ExtensionState>().shutdown)?;
    let (files, revision) = operation
        .read(sources::read(&app, &source, operation.cancellation()))
        .await?;
    Ok(plugin_packages::inspect(&files, revision)?.inspection)
}

#[tauri::command]
pub async fn install_plugin(
    app: AppHandle,
    source: PluginSource,
    expected_digest: String,
    publication: Option<PluginPublication>,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<super::super::contracts::ExtensionChange<PluginInstallation>> {
    install_plugin_impl(app, source, expected_digest, publication, job_id, on_stage).await
}

async fn install_plugin_impl(
    app: AppHandle,
    source: PluginSource,
    expected_digest: String,
    publication: Option<PluginPublication>,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<super::super::contracts::ExtensionChange<PluginInstallation>> {
    let operation =
        PluginOperation::begin(&job_id, on_stage, &app.state::<ExtensionState>().shutdown)?;
    let (files, revision) = operation
        .read(sources::read(&app, &source, operation.cancellation()))
        .await?;
    let reviewed = plugin_packages::inspect(&files, revision)?;
    if reviewed.inspection.digest != expected_digest {
        return Err("plugin-source-changed-review-again".into());
    }
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    if let Some(publication) = &publication {
        plugins::marketplaces::require_publication(&app, publication, &source).await?;
        if reviewed.inspection.manifest.name != publication.plugin_name {
            return Err("marketplace-package-name-mismatch".into());
        }
    }
    let installed = plugins::list(&database::pool(&app).await?).await?;
    if publication.as_ref().is_some_and(|publication| {
        installed.iter().any(|plugin| {
            plugin.publication.as_ref().is_some_and(|existing| {
                existing.marketplace_id == publication.marketplace_id
                    && existing.publisher_id == publication.publisher_id
                    && existing.plugin_name == publication.plugin_name
            })
        })
    }) {
        return Err("marketplace-plugin-already-installed".into());
    }
    let (plugin_id, is_bundled) = match &source {
        PluginSource::Bundled { name } => {
            let package = plugins::bundled::require(name)?;
            if installed.iter().any(|plugin| plugin.id == package.id) {
                return Err("bundled-plugin-already-installed".into());
            }
            (package.id.to_owned(), true)
        }
        _ => (uuid::Uuid::new_v4().to_string(), false),
    };
    operation.commit()?;
    Ok(installation::commit(
        &app,
        &plugin_id,
        source,
        reviewed,
        files,
        is_bundled,
        publication,
    )
    .await?)
}

#[tauri::command]
pub async fn update_plugin(
    app: AppHandle,
    plugin_id: String,
    expected_digest: String,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<super::super::contracts::ExtensionChange<PluginInstallation>> {
    update_plugin_impl(app, plugin_id, expected_digest, job_id, on_stage).await
}

async fn update_plugin_impl(
    app: AppHandle,
    plugin_id: String,
    expected_digest: String,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<super::super::contracts::ExtensionChange<PluginInstallation>> {
    let operation =
        PluginOperation::begin(&job_id, on_stage, &app.state::<ExtensionState>().shutdown)?;
    let old = plugins::load(&database::pool(&app).await?, &plugin_id).await?;
    if old.builtin {
        return Err("builtin-plugin-updated-with-application".into());
    }
    let source = plugins::marketplaces::update_source(&app, &old).await?;
    let (files, revision) = operation
        .read(sources::read(&app, &source, operation.cancellation()))
        .await?;
    let reviewed = plugin_packages::inspect(&files, revision)?;
    if reviewed.inspection.digest != expected_digest {
        return Err("plugin-source-changed-review-again".into());
    }
    if reviewed.inspection.manifest.name != old.revision.manifest.name {
        return Err("plugin-update-identity-changed".into());
    }
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    let current = plugins::load(&database::pool(&app).await?, &plugin_id).await?;
    if current.revision.digest != old.revision.digest {
        return Err("plugin-updated-concurrently-review-again".into());
    }
    if let Some(publication) = &old.publication {
        plugins::marketplaces::require_publication(&app, publication, &source).await?;
    }
    operation.commit()?;
    Ok(installation::commit(
        &app,
        &plugin_id,
        source,
        reviewed,
        files,
        false,
        old.publication,
    )
    .await?)
}

#[tauri::command]
pub async fn list_plugin_installations(app: AppHandle) -> AppResult<Vec<PluginInstallation>> {
    super::reconcile_bundled_plugins(&app).await?;
    plugins::list(&database::pool(&app).await?)
        .await
        .map_err(AppError::from)
}

#[tauri::command]
pub async fn enable_plugin(app: AppHandle, plugin_id: String) -> AppResult<()> {
    set_enabled(app, plugin_id, true)
        .await
        .map_err(AppError::from)
}

#[tauri::command]
pub async fn disable_plugin(app: AppHandle, plugin_id: String) -> AppResult<()> {
    set_enabled(app, plugin_id, false)
        .await
        .map_err(AppError::from)
}

async fn set_enabled(app: AppHandle, plugin_id: String, enabled: bool) -> Result<(), String> {
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    let pool = database::pool(&app).await?;
    let mut plugin = plugins::load(&pool, &plugin_id).await?;
    plugin.enabled = enabled;
    sqlx::query("UPDATE plugins SET document=$1 WHERE id=$2")
        .bind(sqlx::types::Json(&plugin))
        .bind(&plugin_id)
        .execute(&pool)
        .await
        .map_err(|error| error.to_string())?;
    if !enabled {
        super::super::mcp::sessions::revoke_plugin(&app, &plugin_id).await;
    }
    Ok(())
}

#[tauri::command]
pub async fn uninstall_plugin(
    app: AppHandle,
    plugin_id: String,
) -> AppResult<super::super::contracts::ExtensionChange<()>> {
    let state = app.state::<ExtensionState>();
    let _guard = state.content_lock.lock().await;
    Ok(super::installation::remove_installed(&app, &plugin_id).await?)
}

#[tauri::command]
pub async fn inspect_plugin_update(
    app: AppHandle,
    plugin_id: String,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<PluginUpdatePreview> {
    let operation =
        PluginOperation::begin(&job_id, on_stage, &app.state::<ExtensionState>().shutdown)?;
    let plugin = plugins::load(&database::pool(&app).await?, &plugin_id).await?;
    if plugin.builtin {
        return Err("builtin-plugin-updated-with-application".into());
    }
    let source = plugins::marketplaces::update_source(&app, &plugin).await?;
    let (files, revision) = operation
        .read(sources::read(&app, &source, operation.cancellation()))
        .await?;
    let inspection = plugin_packages::inspect(&files, revision)?.inspection;
    Ok(PluginUpdatePreview { source, inspection })
}
