use std::{
    future::Future,
    pin::Pin,
    sync::{Arc, OnceLock},
};

use agent_client_protocol::schema::v1::McpServer;
use tauri::AppHandle;

use crate::extensions::contracts::AgentExtensionSnapshot;

pub(crate) type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

pub(crate) trait ExternalAgentMcpBinding: Send + Sync {
    fn server(&self) -> McpServer;

    fn begin_turn<'a>(
        &'a self,
        app: &'a AppHandle,
        actor_id: &'a str,
        run_id: &'a str,
        extensions: Arc<AgentExtensionSnapshot>,
    ) -> BoxFuture<'a, Result<(), String>>;

    fn end_turn(&self);
}

pub(crate) type McpStarter =
    fn(
        AppHandle,
        String,
        Arc<AgentExtensionSnapshot>,
    ) -> BoxFuture<'static, Result<Arc<dyn ExternalAgentMcpBinding>, String>>;

static MCP_STARTER: OnceLock<McpStarter> = OnceLock::new();

pub(crate) fn register_starter(starter: McpStarter) {
    let _ = MCP_STARTER.set(starter);
}

pub(crate) async fn start(
    app: AppHandle,
    space_id: String,
    extensions: Arc<AgentExtensionSnapshot>,
) -> Result<Arc<dyn ExternalAgentMcpBinding>, String> {
    let starter = MCP_STARTER
        .get()
        .ok_or_else(|| "Agent MCP server starter is not initialized".to_owned())?;
    starter(app, space_id, extensions).await
}
