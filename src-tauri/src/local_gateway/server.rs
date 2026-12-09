use std::{
    path::PathBuf,
    sync::{Arc, RwLock},
    time::Duration,
};

use axum::{body::Body, extract::State, http::Request, response::Response, routing::any, Router};
use serde_json::json;
use sqlx::SqlitePool;
use tauri::{AppHandle, Emitter, Manager};
use tokio::{net::TcpListener, task::JoinHandle};
use tokio_util::sync::CancellationToken;

use super::{
    bridge_routes,
    contracts::{
        LocalGatewayChangeEvent, LocalGatewayChangeKind, LocalGatewayStatus, BRIDGE_API_PREFIX,
    },
    database::StoredGatewaySettings,
    mcp_routes::{self, McpServicePool},
    oauth::{self, flow::OAuthFlowStore},
    pairing::PairingStore,
};
use crate::foundation::local_http::{
    mcp_endpoint, RateLimitConfig, RateLimiter, LOOPBACK_HOST, MCP_PATH,
};

const DISCOVERY_FILE_NAME: &str = "local-gateway.json";

pub(super) struct GatewayHttpState {
    pub(super) app: Option<AppHandle>,
    pub(super) pool: SqlitePool,
    pub(super) pairing: PairingStore,
    pub(super) oauth_flow: OAuthFlowStore,
    pub(super) expected_host: String,
    pub(super) allowed_extension_ids: Arc<RwLock<Vec<String>>>,
    pub(super) version: String,
    pub(super) mcp_pool: McpServicePool,
    pub(super) mcp_limiter: RateLimiter,
    pub(super) bridge_limiter: RateLimiter,
    pub(super) pair_limiter: RateLimiter,
    pub(super) auth_fail_limiter: RateLimiter,
    pub(super) oauth_register_limiter: RateLimiter,
    pub(super) oauth_token_limiter: RateLimiter,
}

struct RunningServer {
    port: u16,
    allowed_extension_ids: Arc<RwLock<Vec<String>>>,
    cancellation: CancellationToken,
    mcp_pool: McpServicePool,
    oauth_flow: OAuthFlowStore,
    handle: JoinHandle<()>,
}

#[derive(Default)]
pub(super) struct GatewayRuntime {
    running: Option<RunningServer>,
    last_error: Option<String>,
}

impl GatewayRuntime {
    pub(super) fn status(&self, settings: &StoredGatewaySettings) -> LocalGatewayStatus {
        let bound_port = self
            .running
            .as_ref()
            .filter(|server| !server.handle.is_finished())
            .map(|server| server.port);
        LocalGatewayStatus {
            enabled: settings.enabled,
            running: bound_port.is_some(),
            port: settings.port,
            bound_port,
            bridge_url: bound_port.map(bridge_endpoint),
            mcp_url: bound_port.map(mcp_endpoint),
            allowed_extension_ids: settings.allowed_extension_ids.clone(),
            last_error: self.last_error.clone(),
        }
    }

    pub(super) fn evict_mcp_client(&self, client_id: &str) {
        if let Some(server) = self.running.as_ref() {
            server.mcp_pool.evict(client_id);
        }
    }

    pub(super) async fn reconcile(
        &mut self,
        app: &AppHandle,
        pool: SqlitePool,
        pairing: PairingStore,
        oauth_flow: OAuthFlowStore,
        settings: &StoredGatewaySettings,
    ) -> LocalGatewayStatus {
        if !settings.enabled {
            self.stop(Some(app)).await;
            self.last_error = None;
            return self.status(settings);
        }
        if let Some(server) = self.running.as_ref() {
            if server.port == settings.port && !server.handle.is_finished() {
                // Update extension allowlist live without bouncing TCP or dropping MCP sessions.
                let mut guard = server
                    .allowed_extension_ids
                    .write()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                *guard = settings.allowed_extension_ids.clone();
                self.last_error = None;
                return self.status(settings);
            }
        }
        self.stop(Some(app)).await;
        match self.start(app, pool, pairing, oauth_flow, settings).await {
            Ok(()) => {
                self.last_error = None;
            }
            Err(error) => {
                log::warn!(
                    "local_gateway failed to bind port {}: {error}",
                    settings.port
                );
                self.last_error = Some(error);
                remove_discovery_file(app).await;
            }
        }
        self.status(settings)
    }

    pub(super) async fn stop(&mut self, app: Option<&AppHandle>) {
        if let Some(server) = self.running.take() {
            let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
            if server.oauth_flow.cancel_all(now) {
                emit_gateway_change(app, LocalGatewayChangeKind::OAuthPending, None);
            }
            server.mcp_pool.clear();
            server.cancellation.cancel();
            let abort_handle = server.handle.abort_handle();
            if tokio::time::timeout(Duration::from_secs(2), server.handle)
                .await
                .is_err()
            {
                abort_handle.abort();
            }
        }
        if let Some(app_handle) = app {
            remove_discovery_file(app_handle).await;
        }
    }

    async fn start(
        &mut self,
        app: &AppHandle,
        pool: SqlitePool,
        pairing: PairingStore,
        oauth_flow: OAuthFlowStore,
        settings: &StoredGatewaySettings,
    ) -> Result<(), String> {
        let listener = TcpListener::bind((LOOPBACK_HOST, settings.port))
            .await
            .map_err(|error| {
                format!(
                    "gateway-port-bind-failed: unable to bind {LOOPBACK_HOST}:{}: {error}",
                    settings.port
                )
            })?;
        let bound_port = listener
            .local_addr()
            .map_err(|error| error.to_string())?
            .port();
        let mcp_pool = McpServicePool::default();
        let allowed_extension_ids = Arc::new(RwLock::new(settings.allowed_extension_ids.clone()));
        let state = Arc::new(GatewayHttpState {
            app: Some(app.clone()),
            pool,
            pairing,
            oauth_flow: oauth_flow.clone(),
            expected_host: format!("{LOOPBACK_HOST}:{bound_port}"),
            allowed_extension_ids: Arc::clone(&allowed_extension_ids),
            version: app.package_info().version.to_string(),
            mcp_pool: mcp_pool.clone(),
            mcp_limiter: RateLimiter::new(RateLimitConfig {
                max_requests: 120,
                window: Duration::from_secs(60),
            }),
            bridge_limiter: RateLimiter::new(RateLimitConfig {
                max_requests: 120,
                window: Duration::from_secs(60),
            }),
            pair_limiter: RateLimiter::new(RateLimitConfig {
                max_requests: 10,
                window: Duration::from_secs(60),
            }),
            auth_fail_limiter: RateLimiter::new(RateLimitConfig {
                max_requests: 20,
                window: Duration::from_secs(60),
            }),
            oauth_register_limiter: RateLimiter::new(RateLimitConfig {
                max_requests: 20,
                window: Duration::from_secs(60),
            }),
            oauth_token_limiter: RateLimiter::new(RateLimitConfig {
                max_requests: 30,
                window: Duration::from_secs(60),
            }),
        });
        let router = build_router(state);
        let cancellation = CancellationToken::new();
        let shutdown_token = cancellation.clone();
        let handle = tokio::spawn(async move {
            let server = axum::serve(listener, router).with_graceful_shutdown(async move {
                shutdown_token.cancelled().await;
            });
            if let Err(error) = server.await {
                log::warn!("local_gateway server exited with error: {error}");
            }
        });
        write_discovery_file(app, bound_port).await;
        self.running = Some(RunningServer {
            port: bound_port,
            allowed_extension_ids,
            cancellation,
            mcp_pool,
            oauth_flow,
            handle,
        });
        Ok(())
    }
}

pub(super) fn build_router(state: Arc<GatewayHttpState>) -> Router {
    bridge_routes::router()
        .merge(oauth::routes::router())
        .merge(oauth::handoff::router())
        .route(MCP_PATH, any(mcp_dispatch))
        .with_state(state)
}

pub(super) fn emit_gateway_change(
    app: Option<&AppHandle>,
    kind: LocalGatewayChangeKind,
    client_name: Option<String>,
) {
    let Some(app_handle) = app else {
        return;
    };
    let _ = app_handle.emit(
        crate::foundation::tauri_events::LOCAL_GATEWAY_CHANGED,
        LocalGatewayChangeEvent { kind, client_name },
    );
}

async fn mcp_dispatch(
    State(state): State<Arc<GatewayHttpState>>,
    request: Request<Body>,
) -> Result<Response, axum::http::StatusCode> {
    mcp_routes::handle_mcp_request(state, request).await
}

pub(super) fn bridge_endpoint(port: u16) -> String {
    format!("http://{LOOPBACK_HOST}:{port}{BRIDGE_API_PREFIX}")
}

fn discovery_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join(DISCOVERY_FILE_NAME))
}

async fn write_discovery_file(app: &AppHandle, port: u16) {
    let Some(path) = discovery_path(app) else {
        return;
    };
    let payload = json!({
        "version": 1,
        "port": port,
        "bridgeUrl": bridge_endpoint(port),
        "mcpUrl": mcp_endpoint(port),
    });
    let Ok(bytes) = serde_json::to_vec_pretty(&payload) else {
        return;
    };
    let result = crate::foundation::blocking::run(move || write_private_file(&path, &bytes)).await;
    if let Err(error) = result {
        log::warn!("local_gateway failed to write discovery file: {error}");
    }
}

async fn remove_discovery_file(app: &AppHandle) {
    let Some(path) = discovery_path(app) else {
        return;
    };
    let _ = crate::foundation::blocking::run(move || {
        let _ = std::fs::remove_file(path);
        Ok::<_, String>(())
    })
    .await;
}

fn write_private_file(path: &PathBuf, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let tmp = path.with_extension(format!("json.{}.tmp", uuid::Uuid::new_v4()));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&tmp).map_err(|error| error.to_string())?;
    file.write_all(bytes).map_err(|error| error.to_string())?;
    file.sync_all().map_err(|error| error.to_string())?;
    std::fs::rename(&tmp, path).map_err(|error| {
        let _ = std::fs::remove_file(&tmp);
        error.to_string()
    })
}
