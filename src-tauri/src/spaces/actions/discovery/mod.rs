mod catalog;
mod policy;

#[cfg(test)]
pub(crate) use catalog::FALLBACK_SUMMARY;
pub(crate) use catalog::{
    action_specification, capability_index, catalog_entries, summary, CatalogEntryFormat,
};
pub(crate) use policy::{ExternalMcpAccessLevel, ExternalMcpPolicy};

use tauri::AppHandle;

use super::{
    SpaceActionCategory, SpaceActionDefinition, SpaceActionImpact, SpaceActionScope,
    SpaceActionTier,
};
use crate::ai::contracts::{ExecutionCapability, RoutingPurpose};

/// Which cloud media generation modalities are configured in Knovum AI settings.
/// Shared across Built-in Agent, Desktop ACP MCP, and External MCP so unconfigured
/// cloud generation Actions are never advertised to mislead an Agent.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct ConfiguredMedia {
    pub(crate) image: bool,
    pub(crate) video: bool,
}

impl ConfiguredMedia {
    pub(crate) fn from_app(app: &AppHandle) -> Self {
        let Ok(models) = crate::ai::settings::list_available_models(app, None) else {
            return Self::default();
        };
        Self {
            image: models.iter().any(|model| {
                model
                    .capabilities
                    .contains(&ExecutionCapability::ImageGeneration)
            }),
            video: models.iter().any(|model| {
                model
                    .capabilities
                    .contains(&ExecutionCapability::VideoGeneration)
            }),
        }
    }

    pub(crate) const fn any(self) -> bool {
        self.image || self.video
    }
}

/// Conversational / MCP surface sharing declarative capability projection rules.
/// Tier 1 direct tools and Tier 2 on-demand Actions are strictly disjoint per surface
/// (One Canonical Way: no capability is advertised on two competing paths).
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AgentSurface<'a> {
    /// Built-in Deep Agent operating inside a single Space conversation.
    Builtin,
    /// Desktop ACP Agent connected over local MCP (`multi_space` is true when unscoped).
    DesktopMcp { multi_space: bool },
    /// External MCP client authenticated via Local Gateway policy.
    ExternalMcp(&'a ExternalMcpPolicy),
}

/// Whether an Action's contract is designed for conversational Agents or MCP clients.
pub(crate) const fn is_agent_capable(action: &SpaceActionDefinition) -> bool {
    !matches!(action.tier, SpaceActionTier::CanvasOnly)
}

/// Whether an Action's required cloud media generation modality is configured.
pub(crate) fn is_media_ready(action: &SpaceActionDefinition, media: ConfiguredMedia) -> bool {
    if action.category == SpaceActionCategory::Generation
        && action.impact == SpaceActionImpact::ReadOnly
    {
        return media.any();
    }
    match action.routing_purpose {
        None => true,
        Some(RoutingPurpose::ImageGeneration) => media.image,
        Some(RoutingPurpose::VideoGeneration) => media.video,
        Some(
            RoutingPurpose::Agent
            | RoutingPurpose::Writing
            | RoutingPurpose::VisualUnderstanding
            | RoutingPurpose::Translation,
        ) => false,
    }
}

/// Whether an Action is permitted by surface scope and client policy.
pub(crate) fn is_policy_allowed(action: &SpaceActionDefinition, surface: AgentSurface<'_>) -> bool {
    match surface {
        AgentSurface::Builtin => action.scope == SpaceActionScope::SingleSpace,
        AgentSurface::DesktopMcp { multi_space } => {
            action.scope == SpaceActionScope::SingleSpace || multi_space
        }
        AgentSurface::ExternalMcp(policy) => policy.allows_action(action),
    }
}

/// Whether an Action is visible and authorized on `surface` with current `media` settings.
pub(crate) fn is_surface_visible(
    action: &SpaceActionDefinition,
    surface: AgentSurface<'_>,
    media: ConfiguredMedia,
) -> bool {
    is_agent_capable(action) && is_media_ready(action, media) && is_policy_allowed(action, surface)
}

/// Whether an Action is exposed directly in Tier 1 on `surface`.
pub(crate) const fn is_tier_one(action: &SpaceActionDefinition, surface: AgentSurface<'_>) -> bool {
    match surface {
        AgentSurface::Builtin => {
            matches!(
                action.tier,
                SpaceActionTier::Core | SpaceActionTier::BuiltinCore
            )
        }
        AgentSurface::DesktopMcp { .. } | AgentSurface::ExternalMcp(_) => {
            matches!(action.tier, SpaceActionTier::Core)
        }
    }
}

/// Whether an Action belongs in the Tier 2 on-demand catalog (`list_actions` / `query_action` / `run_action`).
pub(crate) fn is_on_demand(
    action: &SpaceActionDefinition,
    surface: AgentSurface<'_>,
    media: ConfiguredMedia,
) -> bool {
    is_surface_visible(action, surface, media) && !is_tier_one(action, surface)
}

/// Resolves an Action targeted by Tier 2 `list_actions` / `query_action` / `run_action`,
/// enforcing surface policy, media readiness, and strict mutual exclusion with Tier 1 direct tools.
pub(crate) fn require_on_demand_action(
    action_id: &str,
    surface: AgentSurface<'_>,
    media: ConfiguredMedia,
) -> Result<&'static SpaceActionDefinition, String> {
    let definition = super::require(action_id)?;
    if super::is_agent_inference(definition) {
        return Err(
            "agent-inference-reentry: perform reasoning directly and publish the result; Knovum text inference Actions are reserved for direct canvas derivations".into(),
        );
    }
    if !is_agent_capable(definition) {
        return Err(format!(
            "canvas-only-action: {} is an interactive canvas tool and is not exposed to Agent sessions",
            definition.id
        ));
    }
    if is_tier_one(definition, surface) {
        return Err(format!(
            "use-direct-tool: {} is a direct core tool; call {} directly instead",
            definition.id,
            wire_name(definition)
        ));
    }
    if !is_policy_allowed(definition, surface) {
        return Err(format!(
            "permission-denied: action {} is not permitted for this session policy",
            definition.id
        ));
    }
    if !is_media_ready(definition, media) {
        return Err(format!(
            "media-model-not-configured: configure a compatible cloud generation model in Knovum AI settings to use {}",
            definition.id
        ));
    }
    Ok(definition)
}

/// Resolves an on-demand read-only Action for `query_action` (CQRS query side).
pub(crate) fn require_query_action(
    action_id: &str,
    surface: AgentSurface<'_>,
    media: ConfiguredMedia,
) -> Result<&'static SpaceActionDefinition, String> {
    let definition = require_on_demand_action(action_id.trim(), surface, media)?;
    if definition.impact != SpaceActionImpact::ReadOnly {
        return Err(format!(
            "query-action-not-read-only: {} modifies state; call run_action instead",
            definition.id
        ));
    }
    Ok(definition)
}

/// Resolves an on-demand mutating or generative Action for `run_action` (CQRS command side).
pub(crate) fn require_run_action(
    action_id: &str,
    surface: AgentSurface<'_>,
    media: ConfiguredMedia,
) -> Result<&'static SpaceActionDefinition, String> {
    let definition = require_on_demand_action(action_id.trim(), surface, media)?;
    if definition.impact == SpaceActionImpact::ReadOnly {
        return Err(format!(
            "run-action-read-only: {} is read-only; call query_action instead",
            definition.id
        ));
    }
    Ok(definition)
}

pub(crate) struct ListActionsQuery<'a> {
    pub(crate) category: Option<&'a str>,
    pub(crate) include_schemas: bool,
    pub(crate) action_id: Option<&'a str>,
    pub(crate) action_ids: Option<&'a [String]>,
}

/// Single progressive discovery implementation shared by Built-in Agent, Desktop ACP MCP,
/// and External MCP (`list_actions`).
pub(crate) fn list_on_demand_actions(
    query: ListActionsQuery<'_>,
    surface: AgentSurface<'_>,
    media: ConfiguredMedia,
) -> Result<serde_json::Value, String> {
    if let Some(action_id) = query.action_id.map(str::trim).filter(|id| !id.is_empty()) {
        let definition = require_on_demand_action(action_id, surface, media)?;
        return Ok(action_specification(definition));
    }
    if let Some(action_ids) = query.action_ids.filter(|ids| !ids.is_empty()) {
        let mut specifications = Vec::with_capacity(action_ids.len());
        for raw_id in action_ids {
            let definition = require_on_demand_action(raw_id.trim(), surface, media)?;
            specifications.push(action_specification(definition));
        }
        return Ok(serde_json::json!({ "actions": specifications }));
    }
    let category_filter = query.category.map(SpaceActionCategory::parse).transpose()?;
    let format = if query.include_schemas {
        CatalogEntryFormat::Specification
    } else {
        CatalogEntryFormat::Compact
    };
    let actions = catalog_entries(
        super::definitions()
            .iter()
            .filter(|action| is_on_demand(action, surface, media)),
        category_filter,
        format,
    );
    Ok(serde_json::json!({ "actions": actions }))
}

/// Canonical Tier 1 wire tool name (`snake_case` bijection of kebab-case Action ID).
pub(crate) fn wire_name(definition: &SpaceActionDefinition) -> String {
    definition.id.replace('-', "_")
}
