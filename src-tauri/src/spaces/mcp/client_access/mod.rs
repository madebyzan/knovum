//! Lets MCP clients outside Knovum (Claude Code, other coding agents) use the Space tools.
//! Knovum is both the OAuth 2.1 authorization server and the protected resource on one loopback
//! listener; each authorization is one Space, one external-agent Run and short-lived grants.

mod authorize;
mod bridge;
pub(crate) mod commands;
mod consent;
pub(crate) mod contracts;
mod credentials;
mod desktop;
mod metadata;
mod redirect;
mod registration;
mod resource;
mod scope;
mod server;
mod store;
mod token;

use std::sync::Arc;

use tauri::{AppHandle, Manager};
use tokio_util::sync::CancellationToken;

use server::ClientAccessServer;
use store::Settings;

#[derive(Default)]
pub(crate) struct ClientAccessState(tokio::sync::Mutex<Listener>);

#[derive(Default)]
struct Listener {
    running: Option<Running>,
    error: Option<String>,
}

struct Running {
    server: Arc<ClientAccessServer>,
    cancellation: CancellationToken,
}

impl Drop for Running {
    fn drop(&mut self) {
        self.cancellation.cancel();
    }
}

pub(crate) fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let settings = match load_settings().await {
            Ok(settings) => settings,
            Err(error) => {
                log::error!("MCP client access settings could not load: {error}");
                return;
            }
        };
        if settings.enabled {
            apply(&app, settings).await;
        }
    });
}

async fn load_settings() -> Result<Settings, String> {
    store::load_settings(crate::secrets::database().await?).await
}

/// Replaces the running listener with one for `settings`. A port that cannot be bound is kept
/// as the listener error for Settings to show.
async fn apply(app: &AppHandle, settings: Settings) {
    let state = app.state::<ClientAccessState>();
    let mut listener = state.0.lock().await;
    listener.running = None;
    listener.error = None;
    if !settings.enabled {
        return;
    }
    match listen(app, settings.port).await {
        Ok(running) => listener.running = Some(running),
        Err(error) => {
            log::error!(
                "MCP client access could not listen on port {}: {error}",
                settings.port
            );
            listener.error = Some(error);
        }
    }
}

async fn listen(app: &AppHandle, port: u16) -> Result<Running, String> {
    let socket = tokio::net::TcpListener::bind((super::transport::MCP_HOST, port))
        .await
        .map_err(|error| error.to_string())?;
    let cancellation = CancellationToken::new();
    let bridge = desktop::DesktopBridge::new(app.clone(), cancellation.child_token());
    let pool = crate::secrets::database().await?.clone();
    let server = ClientAccessServer::new(port, pool, Arc::new(bridge));
    let router = server.router();
    let shutdown = cancellation.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = axum::serve(socket, router)
            .with_graceful_shutdown(shutdown.cancelled_owned())
            .await
        {
            log::error!("MCP client access listener failed: {error}");
        }
    });
    Ok(Running {
        server,
        cancellation,
    })
}

#[cfg(test)]
mod tests;
