use std::path::Path;

use agent_client_protocol::{schema::v1::McpServer, AcpAgent};
use tokio_util::sync::CancellationToken;

use crate::ExternalAgentKind;
use knovum_foundation::app_error::{AppError, AppResult};

pub(super) const INITIALIZE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);
pub(super) const START_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);
pub(super) const SESSION_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);
pub(super) const CANCEL_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);

/// Launches the sandboxed Agent that will be handed `mcp_servers`; the launch guarantees those
/// endpoints are reachable while isolating the subprocess from sensitive host files and env vars.
pub(super) async fn runtime(
    kind: ExternalAgentKind,
    workspace: &Path,
    mcp_servers: &[McpServer],
    cancellation: &CancellationToken,
) -> AppResult<AcpAgent> {
    let environment =
        super::direct_endpoints::environment(mcp_servers, |name| std::env::var(name).ok())?;
    let path = tokio::select! {
        biased;
        _ = cancellation.cancelled() => {
            return Err(AppError::cancelled("Agent session was cancelled"));
        }
        path = super::discovery::system_path() => path,
    }?;
    super::registry::runtime(kind, workspace, &path, environment)
}

pub(super) fn finish(outcome: Result<bool, agent_client_protocol::Error>) -> AppResult<()> {
    match outcome {
        Ok(true) => Err(AppError::cancelled("Agent session was cancelled")),
        Ok(false) => Ok(()),
        Err(error) => Err(super::error::map_acp_error(error)),
    }
}
