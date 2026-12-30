use std::sync::Arc;

use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use agent_client_protocol::schema::v1::{HttpHeader, McpServer, McpServerHttp};

use super::agent_turn::{AgentTurn, AgentTurns};
use crate::spaces::external_conversations::{ExternalAgentMcpBinding, McpBoxFuture};
use knovum_extensions::contracts::AgentExtensionSnapshot;

/// ACP MCP server name announced to in-app desktop Agent sessions.
///
/// Kept distinct from `"knovum"` (which Knovum's Local Access guide recommends for external MCP
/// client configs such as `~/.codex/config.toml`) so ACP adapters like `codex-acp` do not skip
/// the per-session server when the user already defines `[mcp_servers.knovum]` locally.
pub(crate) const DESKTOP_AGENT_MCP_SERVER_NAME: &str = "knovum_session";

/// The Knovum MCP server one desktop Agent runtime is given. It is announced to the Agent once,
/// when its session is created, and serves every turn of that runtime; each turn binds the
/// grant, Run and extensions it acts for.
pub(crate) struct AgentMcpBinding {
    endpoint: String,
    authorization: String,
    space_id: String,
    turns: AgentTurns,
    cancellation: CancellationToken,
}

impl AgentMcpBinding {
    pub(crate) fn server(&self) -> McpServer {
        McpServer::Http(
            McpServerHttp::new(DESKTOP_AGENT_MCP_SERVER_NAME, self.endpoint.clone()).headers(
                vec![HttpHeader::new(
                    "Authorization",
                    self.authorization.clone(),
                )],
            ),
        )
    }

    /// Authorizes `actor_id` — the Agent principal of this turn — and points every call the
    /// Agent makes until `end_turn` at `run_id`.
    pub(crate) async fn begin_turn(
        &self,
        app: &AppHandle,
        actor_id: &str,
        run_id: &str,
        extensions: Arc<AgentExtensionSnapshot>,
    ) -> Result<(), String> {
        let grant_id = crate::spaces::authorization::ensure_external_agent_grant(
            app,
            &self.space_id,
            None,
            actor_id,
            super::action_tools::desktop_agent_action_ids(app),
        )
        .await?;
        self.turns.begin(AgentTurn {
            grant_id,
            run_id: run_id.to_owned(),
            extensions,
        })
    }

    pub(crate) fn end_turn(&self) {
        self.turns.end();
    }
}

impl ExternalAgentMcpBinding for AgentMcpBinding {
    fn server(&self) -> McpServer {
        AgentMcpBinding::server(self)
    }

    fn begin_turn<'a>(
        &'a self,
        app: &'a AppHandle,
        actor_id: &'a str,
        run_id: &'a str,
        extensions: Arc<AgentExtensionSnapshot>,
    ) -> McpBoxFuture<'a, Result<(), String>> {
        Box::pin(AgentMcpBinding::begin_turn(
            self, app, actor_id, run_id, extensions,
        ))
    }

    fn end_turn(&self) {
        AgentMcpBinding::end_turn(self);
    }
}

pub(crate) fn start_boxed(
    app: AppHandle,
    space_id: String,
    extensions: Arc<AgentExtensionSnapshot>,
) -> McpBoxFuture<'static, Result<Arc<dyn ExternalAgentMcpBinding>, String>> {
    Box::pin(async move {
        let binding = start(app, space_id, extensions).await?;
        Ok(Arc::new(binding) as Arc<dyn ExternalAgentMcpBinding>)
    })
}

impl Drop for AgentMcpBinding {
    fn drop(&mut self) {
        self.cancellation.cancel();
    }
}

/// Starts the server for a runtime whose session offers `extensions`.
pub(crate) async fn start(
    app: AppHandle,
    space_id: String,
    extensions: Arc<AgentExtensionSnapshot>,
) -> Result<AgentMcpBinding, String> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|error| error.to_string())?;
    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();
    let token = uuid::Uuid::new_v4().to_string();
    let cancellation = CancellationToken::new();
    let turns = AgentTurns::new(extensions);
    let router = super::transport::router(
        app,
        port,
        token.clone(),
        Some(space_id.clone()),
        turns.clone(),
        cancellation.child_token(),
    );
    let shutdown = cancellation.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = axum::serve(listener, router)
            .with_graceful_shutdown(shutdown.cancelled_owned())
            .await
        {
            log::error!("Agent knowledge MCP server failed: {error}");
        }
    });
    Ok(AgentMcpBinding {
        endpoint: super::transport::endpoint(port),
        authorization: format!("Bearer {token}"),
        space_id,
        turns,
        cancellation,
    })
}
