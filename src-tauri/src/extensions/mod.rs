mod connector_commands;
mod mcp_commands;
mod plugin_commands;
mod skill_commands;

use std::sync::Arc;

use knovum_extensions::{
    contracts::PluginOperationStage, plugins::operations::PluginStageObserver, ExtensionRuntime,
};
use tauri::{ipc::Channel, plugin::TauriPlugin, AppHandle, Manager, Wry};

use crate::foundation::tauri_paths::{
    OwnedTauriAppPaths, OwnedTauriMaintenanceGate, OwnedTauriOpener,
};
use crate::secrets::HostSecretStore;

pub(crate) fn runtime(app: &AppHandle) -> ExtensionRuntime {
    app.state::<ExtensionRuntime>().inner().clone()
}

pub(crate) fn stage_observer(channel: Channel<PluginOperationStage>) -> PluginStageObserver {
    Arc::new(move |stage| {
        if let Err(error) = channel.send(stage) {
            log::debug!("plugin operation observer disconnected: {error}");
        }
    })
}

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("extensions")
        .setup(|app, _| {
            app.manage(ExtensionRuntime::new(
                OwnedTauriAppPaths::shared(app),
                HostSecretStore::shared(),
                OwnedTauriOpener::shared(app),
                OwnedTauriMaintenanceGate::shared(app),
            ));
            Ok(())
        })
        .on_event(|app, event| {
            if matches!(event, tauri::RunEvent::Ready) {
                let runtime = runtime(app);
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = knovum_extensions::recovery::ready(&runtime).await {
                        log::error!("Extension runtime initialization failed: {error}");
                    }
                });
            }
            if matches!(event, tauri::RunEvent::Exit) {
                let runtime = runtime(app);
                tauri::async_runtime::block_on(runtime.shutdown());
            }
        })
        .invoke_handler(tauri::generate_handler![
            plugin_commands::cancel_plugin_operation,
            plugin_commands::inspect_plugin_source,
            plugin_commands::inspect_plugin_update,
            plugin_commands::install_plugin,
            plugin_commands::update_plugin,
            plugin_commands::list_plugin_installations,
            plugin_commands::enable_plugin,
            plugin_commands::disable_plugin,
            plugin_commands::uninstall_plugin,
            plugin_commands::create_plugin_marketplace,
            plugin_commands::refresh_plugin_marketplace,
            plugin_commands::delete_plugin_marketplace,
            plugin_commands::search_plugins,
            skill_commands::list_skills,
            skill_commands::read_skill,
            skill_commands::read_skill_file,
            skill_commands::create_skill,
            skill_commands::save_skill_revision,
            skill_commands::import_skill,
            skill_commands::export_skill,
            skill_commands::duplicate_skill,
            skill_commands::enable_skill,
            skill_commands::disable_skill,
            skill_commands::delete_skill,
            mcp_commands::read_mcp_resource,
            mcp_commands::get_mcp_prompt,
            connector_commands::create_mcp_server,
            mcp_commands::create_mcp_connection,
            mcp_commands::update_mcp_connection,
            mcp_commands::list_mcp_connections,
            mcp_commands::check_mcp_connection,
            mcp_commands::delete_mcp_connection,
            connector_commands::list_connector_accounts,
            connector_commands::list_connector_definitions,
            connector_commands::update_connector_definition,
            connector_commands::delete_connector_definition,
            connector_commands::configure_plugin_connector,
            connector_commands::connect_account,
            connector_commands::cancel_connector_authorization,
            connector_commands::disconnect_account,
            mcp_commands::get_availability,
        ])
        .build()
}
