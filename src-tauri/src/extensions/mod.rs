pub(crate) mod availability;
mod connector_lifecycle;
mod connector_requirements;
mod connectors;
mod content;
pub(crate) mod contracts;
mod database;
pub(crate) mod mcp;
mod mcp_commands;
pub(crate) mod mcp_invocation;
mod mcp_protocol;
mod plugin_lifecycle;
mod plugin_packages;
mod plugins;
pub(crate) mod reclamation;
pub(crate) mod recovery;
mod skill_commands;
mod skills;
pub(crate) mod snapshots;

use sqlx::SqlitePool;
use std::{collections::HashMap, sync::Arc};
use tauri::{plugin::TauriPlugin, Manager, Wry};
use tokio::sync::{Mutex, OnceCell};

#[derive(Default)]
pub(crate) struct ExtensionState {
    shutdown: tokio_util::sync::CancellationToken,
    database: OnceCell<SqlitePool>,
    recovery: OnceCell<Result<(), String>>,
    content_lock: Mutex<()>,
    sessions: Mutex<mcp::sessions::Sessions>,
    credential_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    account_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    /// The authorization attempt in flight per account, as `(attempt id, the user's cancel)`.
    authorizations: Mutex<HashMap<String, (String, tokio_util::sync::CancellationToken)>>,
    oauth_clients: Mutex<
        HashMap<
            String,
            rmcp::transport::auth::AuthClient<
                crate::extensions::mcp_protocol::http_client::BoundedHttpClient,
            >,
        >,
    >,
}

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("extensions")
        .setup(|app, _| {
            app.manage(ExtensionState::default());
            Ok(())
        })
        .on_event(|app, event| {
            if matches!(event, tauri::RunEvent::Ready) {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = recovery::ready(&app).await {
                        log::error!("Extension runtime initialization failed: {error}");
                    }
                });
            }
            if matches!(event, tauri::RunEvent::Exit) {
                tauri::async_runtime::block_on(shutdown(app));
            }
        })
        .invoke_handler(tauri::generate_handler![
            plugins::operations::cancel_plugin_operation,
            plugin_lifecycle::commands::inspect_plugin_source,
            plugin_lifecycle::commands::inspect_plugin_update,
            plugin_lifecycle::commands::install_plugin,
            plugin_lifecycle::commands::update_plugin,
            plugin_lifecycle::commands::list_plugin_installations,
            plugin_lifecycle::commands::enable_plugin,
            plugin_lifecycle::commands::disable_plugin,
            plugin_lifecycle::commands::uninstall_plugin,
            plugins::marketplaces::create_plugin_marketplace,
            plugins::marketplaces::refresh_plugin_marketplace,
            plugins::marketplaces::delete_plugin_marketplace,
            plugins::marketplaces::search_plugins,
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
            mcp::browsing::read_mcp_resource,
            mcp::browsing::get_mcp_prompt,
            connector_lifecycle::server_creation::create_mcp_server,
            mcp_commands::create_mcp_connection,
            mcp_commands::update_mcp_connection,
            mcp_commands::list_mcp_connections,
            mcp_commands::check_mcp_connection,
            mcp_commands::delete_mcp_connection,
            connector_lifecycle::account_commands::list_connector_accounts,
            connector_lifecycle::definition_commands::list_connector_definitions,
            connector_lifecycle::definition_commands::update_connector_definition,
            connector_lifecycle::definition_commands::delete_connector_definition,
            connector_lifecycle::plugin_configuration::configure_plugin_connector,
            connector_lifecycle::account_commands::connect_account,
            connector_lifecycle::account_commands::cancel_connector_authorization,
            connector_lifecycle::account_commands::disconnect_account,
            availability::get_availability,
        ])
        .build()
}

pub(crate) fn reserve_plugin_operations_for_maintenance(
) -> Result<crate::foundation::job_registry::JobAdmissionReservation, String> {
    plugins::operations::reserve_maintenance()
}

async fn shutdown(app: &tauri::AppHandle) {
    let state = app.state::<ExtensionState>();
    state.shutdown.cancel();
    mcp::sessions::shutdown(app).await;
    state.oauth_clients.lock().await.clear();
}

#[cfg(test)]
mod tests;
