use axum::Router;
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use super::{session_mode::McpSessionMode, SpaceMcpServer};

pub(super) fn router(
    app: AppHandle,
    port: u16,
    token: String,
    space_scope: Option<String>,
    turns: super::agent_turn::AgentTurns,
    cancellation: CancellationToken,
) -> Router {
    crate::foundation::local_http::mcp_router(port, token, cancellation, move || {
        Ok(SpaceMcpServer {
            app: app.clone(),
            space_scope: space_scope.clone(),
            mode: McpSessionMode::AgentTurn(turns.clone()),
        })
    })
}

pub(super) fn endpoint(port: u16) -> String {
    crate::foundation::local_http::mcp_endpoint(port)
}
