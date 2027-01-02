mod audit;
mod bridge;
mod commands;
mod companion_approval;
mod companion_extension;
pub(crate) mod contracts;
mod credentials;
mod database;
mod http_state;
mod mcp_pool;
mod mcp_routes;
pub(crate) mod oauth;
mod oauth_http;
mod pairing;
mod server;

#[cfg(test)]
mod tests;

use std::sync::Arc;

use sqlx::SqlitePool;
use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Manager, Wry,
};
use tokio::sync::{Mutex, OnceCell};

pub(crate) struct WindowFocusHook(pub fn(&AppHandle) -> Result<(), String>);

pub(crate) struct LocalGatewayState {
    database: OnceCell<SqlitePool>,
    pairing: pairing::PairingStore,
    companion_approval: companion_approval::CompanionApprovalStore,
    oauth_flow: oauth::flow::OAuthFlowStore,
    runtime: Arc<Mutex<server::GatewayRuntime>>,
}

impl Default for LocalGatewayState {
    fn default() -> Self {
        Self {
            database: OnceCell::new(),
            pairing: pairing::PairingStore::default(),
            companion_approval: companion_approval::CompanionApprovalStore::default(),
            oauth_flow: oauth::flow::OAuthFlowStore::default(),
            runtime: Arc::new(Mutex::new(server::GatewayRuntime::default())),
        }
    }
}

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    Builder::new("local-gateway")
        .invoke_handler(tauri::generate_handler![
            commands::get_status,
            commands::update_settings,
            commands::list_clients,
            commands::create_client,
            commands::update_client,
            commands::rotate_client_token,
            commands::revoke_client,
            commands::create_pairing_challenge,
            commands::get_pairing_challenge,
            commands::cancel_pairing_challenge,
            commands::list_audit_events,
            commands::clear_audit_log,
            commands::get_pending_oauth_authorization,
            commands::decide_oauth_authorization,
            commands::get_pending_companion_approval,
            commands::decide_companion_approval,
            commands::get_companion_extension_status,
            commands::open_companion_extension_dir,
        ])
        .build()
}

pub(crate) fn install(app: &AppHandle) {
    app.manage(LocalGatewayState::default());
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let sync_handle = app_handle.clone();
        if let Err(error) = crate::foundation::blocking::run(move || {
            companion_extension::sync_bundled_extension(&sync_handle).map(|_| ())
        })
        .await
        {
            log::warn!("local_gateway failed to sync bundled companion extension: {error}");
        }
        let pool = match database::pool(&app_handle).await {
            Ok(pool) => pool,
            Err(error) => {
                log::warn!("local_gateway failed to initialize database on startup: {error}");
                return;
            }
        };
        let settings = match database::load_settings(&pool).await {
            Ok(settings) => settings,
            Err(error) => {
                log::warn!("local_gateway failed to load settings on startup: {error}");
                return;
            }
        };
        if !settings.enabled {
            return;
        }
        let state = app_handle.state::<LocalGatewayState>();
        let mut runtime = state.runtime.lock().await;
        let _ = runtime
            .reconcile(
                &app_handle,
                pool,
                state.pairing.clone(),
                state.companion_approval.clone(),
                state.oauth_flow.clone(),
                &settings,
            )
            .await;
    });
}

pub(crate) async fn shutdown(app: &AppHandle) {
    if let Some(state) = app.try_state::<LocalGatewayState>() {
        let mut runtime = state.runtime.lock().await;
        runtime.stop(Some(app)).await;
    }
}
