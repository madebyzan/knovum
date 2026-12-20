mod commands;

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
            commands::plugin::cancel_plugin_operation,
            commands::plugin::inspect_plugin_source,
            commands::plugin::inspect_plugin_update,
            commands::plugin::install_plugin,
            commands::plugin::update_plugin,
            commands::plugin::list_plugin_installations,
            commands::plugin::enable_plugin,
            commands::plugin::disable_plugin,
            commands::plugin::uninstall_plugin,
            commands::plugin::create_plugin_marketplace,
            commands::plugin::refresh_plugin_marketplace,
            commands::plugin::delete_plugin_marketplace,
            commands::plugin::search_plugins,
            commands::skill::list_skills,
            commands::skill::read_skill,
            commands::skill::read_skill_file,
            commands::skill::create_skill,
            commands::skill::save_skill_revision,
            commands::skill::import_skill,
            commands::skill::export_skill,
            commands::skill::duplicate_skill,
            commands::skill::enable_skill,
            commands::skill::disable_skill,
            commands::skill::delete_skill,
            commands::mcp::read_mcp_resource,
            commands::mcp::get_mcp_prompt,
            commands::connector::create_mcp_server,
            commands::mcp::create_mcp_connection,
            commands::mcp::update_mcp_connection,
            commands::mcp::list_mcp_connections,
            commands::mcp::check_mcp_connection,
            commands::mcp::delete_mcp_connection,
            commands::connector::list_connector_accounts,
            commands::connector::list_connector_definitions,
            commands::connector::update_connector_definition,
            commands::connector::delete_connector_definition,
            commands::connector::configure_plugin_connector,
            commands::connector::connect_account,
            commands::connector::cancel_connector_authorization,
            commands::connector::disconnect_account,
            commands::mcp::get_availability,
        ])
        .build()
}
