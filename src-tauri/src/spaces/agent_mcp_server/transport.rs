use axum::Router;
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use super::SpaceMcpServer;

pub(super) fn router(
    app: AppHandle,
    port: u16,
    token: String,
    space_scope: Option<String>,
    turns: super::agent_turn::AgentTurns,
    cancellation: CancellationToken,
) -> Router {
    crate::foundation::loopback_mcp::router(port, token, cancellation, move || {
        Ok(SpaceMcpServer {
            app: app.clone(),
            space_scope: space_scope.clone(),
            turns: turns.clone(),
        })
    })
}

pub(super) fn endpoint(port: u16) -> String {
    crate::foundation::loopback_mcp::endpoint(port)
}
