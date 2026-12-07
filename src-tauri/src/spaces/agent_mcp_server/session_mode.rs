use std::{collections::BTreeSet, sync::Arc};

use rmcp::ErrorData as McpError;

use super::agent_turn::{AgentTurn, AgentTurns};
use crate::extensions::contracts::AgentExtensionSnapshot;

const EXTERNAL_WRITE_ACTIONS: &[&str] = &[
    "create-node",
    "update-node",
    "commit-knowledge-changes",
    "edit-space-structure",
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ExternalMcpAccessLevel {
    ReadOnly,
    Capture,
    ReadWrite,
}

#[derive(Clone, Debug)]
pub(crate) struct ExternalMcpPolicy {
    pub(crate) client_id: String,
    pub(crate) client_name: String,
    pub(crate) access_level: ExternalMcpAccessLevel,
    /// `None` authorizes all non-archived Spaces; `Some` restricts access to the listed Space IDs.
    pub(crate) allowed_space_ids: Option<BTreeSet<String>>,
}

impl ExternalMcpPolicy {
    pub(crate) fn allows_space(&self, space_id: &str) -> bool {
        self.allowed_space_ids
            .as_ref()
            .is_none_or(|allowed| allowed.contains(space_id))
    }

    pub(crate) fn allows_capture(&self) -> bool {
        matches!(
            self.access_level,
            ExternalMcpAccessLevel::Capture | ExternalMcpAccessLevel::ReadWrite
        )
    }

    pub(crate) fn allows_write_action(&self, action_id: &str) -> bool {
        self.access_level == ExternalMcpAccessLevel::ReadWrite
            && EXTERNAL_WRITE_ACTIONS.contains(&action_id)
    }

    pub(crate) fn actor_id(&self) -> String {
        format!("external_mcp:{}", self.client_id)
    }
}

#[derive(Clone)]
pub(super) enum McpSessionMode {
    AgentTurn(AgentTurns),
    ExternalClient(ExternalMcpPolicy),
}

impl McpSessionMode {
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
