use std::sync::Arc;

use rmcp::ErrorData as McpError;

use super::agent_turn::{AgentTurn, AgentTurns};
use crate::{
    extensions::contracts::AgentExtensionSnapshot,
    spaces::actions::discovery::{self, AgentSurface},
};

pub(crate) use discovery::{ExternalMcpAccessLevel, ExternalMcpPolicy};

#[derive(Clone)]
pub(super) enum McpSessionMode {
    AgentTurn(AgentTurns),
    ExternalClient(ExternalMcpPolicy),
}

impl McpSessionMode {
    pub(super) fn surface(&self, space_scope: Option<&str>) -> AgentSurface<'_> {
        match self {
            Self::AgentTurn(_) => AgentSurface::DesktopMcp {
                multi_space: space_scope.is_none(),
            },
            Self::ExternalClient(policy) => AgentSurface::ExternalMcp(policy),
        }
    }

    pub(super) fn require_turn(&self) -> Result<Arc<AgentTurn>, McpError> {
        match self {
            Self::AgentTurn(turns) => turns.current(),
            Self::ExternalClient(_) => Err(McpError::invalid_request(
                "This tool is only available inside an active Knovum desktop Agent turn",
                None,
            )),
        }
    }

    pub(super) fn catalog(&self) -> Option<Arc<AgentExtensionSnapshot>> {
        match self {
            Self::AgentTurn(turns) => Some(turns.catalog()),
            Self::ExternalClient(_) => None,
        }
    }

    pub(super) fn external_policy(&self) -> Option<&ExternalMcpPolicy> {
        match self {
            Self::ExternalClient(policy) => Some(policy),
            Self::AgentTurn(_) => None,
        }
    }
}
