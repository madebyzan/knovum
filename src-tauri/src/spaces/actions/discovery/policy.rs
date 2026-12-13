use std::collections::BTreeSet;

use super::super::{
    SpaceActionCategory, SpaceActionDefinition, SpaceActionExecutionMode, SpaceActionImpact,
    SpaceActionScope,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ExternalMcpAccessLevel {
    ReadOnly,
    Capture,
    ReadWrite,
}

/// Declarative capability policy for an authenticated external MCP client.
/// All visible and executable Space Actions are projected from Action metadata
/// (`category`, `impact`, `execution_mode`, `scope`) combined with this policy —
/// never hardcoded action-ID allowlists.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ExternalMcpPolicy {
    pub(crate) client_id: String,
    pub(crate) client_name: String,
    pub(crate) access_level: ExternalMcpAccessLevel,
    /// Explicit fine-grained opt-in for `DeletesResource` actions under `ReadWrite`.
    pub(crate) allow_delete: bool,
    /// `None` authorizes all non-archived Spaces; `Some` restricts access to the listed Space IDs.
    pub(crate) allowed_space_ids: Option<BTreeSet<String>>,
}

impl ExternalMcpPolicy {
    pub(crate) fn allows_space(&self, space_id: &str) -> bool {
        self.allowed_space_ids
            .as_ref()
            .is_none_or(|allowed| allowed.contains(space_id))
    }

    pub(crate) fn allows_multi_space(&self) -> bool {
        self.allowed_space_ids
            .as_ref()
            .is_none_or(|allowed| allowed.len() >= 2)
    }

    pub(crate) fn allows_mutating_run_tool(&self) -> bool {
        matches!(
            self.access_level,
            ExternalMcpAccessLevel::Capture | ExternalMcpAccessLevel::ReadWrite
        )
    }

    pub(crate) fn allows_durable_observation(&self) -> bool {
        self.access_level == ExternalMcpAccessLevel::ReadWrite
    }

    pub(crate) fn allows_action(&self, definition: &SpaceActionDefinition) -> bool {
        if definition.scope == SpaceActionScope::CrossSpace && !self.allows_multi_space() {
            return false;
        }
        match self.access_level {
            ExternalMcpAccessLevel::ReadOnly => {
                definition.impact == SpaceActionImpact::ReadOnly
                    && definition.category != SpaceActionCategory::Generation
            }
            ExternalMcpAccessLevel::Capture => {
                (definition.impact == SpaceActionImpact::ReadOnly
                    && definition.category != SpaceActionCategory::Generation)
                    || (definition.impact == SpaceActionImpact::CreatesResource
                        && definition.execution_mode == SpaceActionExecutionMode::Immediate
                        && definition.category == SpaceActionCategory::Content)
            }
            ExternalMcpAccessLevel::ReadWrite => match definition.impact {
                SpaceActionImpact::ReadOnly
                | SpaceActionImpact::CreatesResource
                | SpaceActionImpact::MutatesResource => true,
                SpaceActionImpact::DeletesResource => self.allow_delete,
            },
        }
    }

    pub(crate) fn actor_id(&self) -> String {
        format!("external_mcp:{}", self.client_id)
    }
}
