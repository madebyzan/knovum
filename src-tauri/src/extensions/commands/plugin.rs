use knovum_extensions::{
    contracts::{
        ExtensionChange, MarketplaceSource, PluginInspection, PluginInstallation,
        PluginMarketplace, PluginOperationStage, PluginPublication, PluginSource,
        PluginUpdatePreview,
    },
    plugin_lifecycle::operations as lifecycle,
    plugins::{marketplaces, operations},
};
use knovum_foundation::app_error::AppResult;
use tauri::{ipc::Channel, AppHandle};

use super::super::{runtime, stage_observer};

#[tauri::command]
pub fn cancel_plugin_operation(job_id: String) -> AppResult<()> {
    operations::cancel_plugin_operation(job_id)
}

#[tauri::command]
pub async fn inspect_plugin_source(
    app: AppHandle,
    source: PluginSource,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<PluginInspection> {
    lifecycle::inspect_plugin_source(runtime(&app), source, job_id, stage_observer(on_stage)).await
}

#[tauri::command]
pub async fn inspect_plugin_update(
    app: AppHandle,
    plugin_id: String,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<PluginUpdatePreview> {
    lifecycle::inspect_plugin_update(runtime(&app), plugin_id, job_id, stage_observer(on_stage))
        .await
}

#[tauri::command]
pub async fn install_plugin(
    app: AppHandle,
    source: PluginSource,
    expected_digest: String,
    publication: Option<PluginPublication>,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<ExtensionChange<PluginInstallation>> {
    lifecycle::install_plugin(
        runtime(&app),
        source,
        expected_digest,
        publication,
        job_id,
        stage_observer(on_stage),
    )
    .await
}

#[tauri::command]
pub async fn update_plugin(
    app: AppHandle,
    plugin_id: String,
    expected_digest: String,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<ExtensionChange<PluginInstallation>> {
    lifecycle::update_plugin(
        runtime(&app),
        plugin_id,
        expected_digest,
        job_id,
        stage_observer(on_stage),
    )
    .await
}

#[tauri::command]
pub async fn list_plugin_installations(app: AppHandle) -> AppResult<Vec<PluginInstallation>> {
    lifecycle::list_plugin_installations(runtime(&app)).await
}

#[tauri::command]
pub async fn enable_plugin(app: AppHandle, plugin_id: String) -> AppResult<()> {
    lifecycle::enable_plugin(runtime(&app), plugin_id).await
}

#[tauri::command]
pub async fn disable_plugin(app: AppHandle, plugin_id: String) -> AppResult<()> {
    lifecycle::disable_plugin(runtime(&app), plugin_id).await
}

#[tauri::command]
pub async fn uninstall_plugin(app: AppHandle, plugin_id: String) -> AppResult<ExtensionChange<()>> {
    lifecycle::uninstall_plugin(runtime(&app), plugin_id).await
}

#[tauri::command]
pub async fn create_plugin_marketplace(
    app: AppHandle,
    source: MarketplaceSource,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<PluginMarketplace> {
    marketplaces::create_plugin_marketplace(runtime(&app), source, job_id, stage_observer(on_stage))
        .await
}

#[tauri::command]
pub async fn refresh_plugin_marketplace(
    app: AppHandle,
    marketplace_id: String,
    job_id: String,
    on_stage: Channel<PluginOperationStage>,
) -> AppResult<PluginMarketplace> {
    marketplaces::refresh_plugin_marketplace(
        runtime(&app),
        marketplace_id,
        job_id,
        stage_observer(on_stage),
    )
    .await
}

#[tauri::command]
pub async fn delete_plugin_marketplace(app: AppHandle, marketplace_id: String) -> AppResult<()> {
    marketplaces::delete_plugin_marketplace(runtime(&app), marketplace_id).await
}

#[tauri::command]
pub async fn search_plugins(app: AppHandle, query: String) -> AppResult<Vec<PluginMarketplace>> {
    marketplaces::search_plugins(runtime(&app), query).await
}
