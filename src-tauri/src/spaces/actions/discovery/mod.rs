mod catalog;

pub(crate) use catalog::{
    action_specification, capability_index, catalog_entries, parameter_schema, summary,
    CatalogEntryFormat,
};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use super::SpaceActionDefinition;
use crate::ai::contracts::{ExecutionCapability, RoutingPurpose};

/// Functional domain grouping used for progressive tool discovery across both
/// the built-in Agent and the local MCP server.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum SpaceActionCategory {
    Reading,
    Content,
    Knowledge,
    Structure,
    Generation,
    ImageEditing,
    VideoEditing,
    Derivation,
}

impl SpaceActionCategory {
    pub(crate) fn parse(raw: &str) -> Result<Self, String> {
        match raw.trim() {
            "reading" => Ok(Self::Reading),
            "content" => Ok(Self::Content),
            "knowledge" => Ok(Self::Knowledge),
            "structure" => Ok(Self::Structure),
            "generation" => Ok(Self::Generation),
            "image-editing" => Ok(Self::ImageEditing),
            "video-editing" => Ok(Self::VideoEditing),
            "derivation" => Ok(Self::Derivation),
            other => Err(format!(
                "action-category-invalid: unknown category '{other}'; expected one of reading, content, knowledge, structure, generation"
            )),
        }
    }

    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Reading => "reading",
            Self::Content => "content",
            Self::Knowledge => "knowledge",
            Self::Structure => "structure",
            Self::Generation => "generation",
            Self::ImageEditing => "image-editing",
            Self::VideoEditing => "video-editing",
            Self::Derivation => "derivation",
        }
    }
}

/// Which cloud media generation modalities are configured in Knovum AI settings.
/// Shared by both the built-in Agent and the local MCP server so unconfigured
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

/// Whether an Action's contract is designed for conversational Agents (as opposed to
/// canvas-only interactive tools such as brush-mask image transforms, local-model layer splits,
/// video subtitling, or direct canvas text derivations).
pub(crate) fn is_agent_capable(action: &SpaceActionDefinition) -> bool {
    !super::is_agent_inference(action)
        && !super::is_image_transform(action.id)
        && !matches!(
            action.id,
            "split-image-layers" | "slice-sticker-sheet" | "add-video-subtitles"
        )
}

/// Whether an Action is available to conversational Agents (built-in or desktop MCP).
/// Excludes canvas-only tools and any cloud media modality the user has not configured.
pub(crate) fn is_agent_visible(action: &SpaceActionDefinition, media: ConfiguredMedia) -> bool {
    if !is_agent_capable(action) {
        return false;
    }
    if action.routing_purpose.is_none() && action.id != "list-ai-models" {
        return true;
    }
    match (action.id, action.routing_purpose) {
        ("list-ai-models", _) => media.any(),
        (_, Some(RoutingPurpose::ImageGeneration)) => media.image,
        (_, Some(RoutingPurpose::VideoGeneration)) => media.video,
        _ => false,
    }
}

pub(crate) fn require_agent_action(
    action_id: &str,
    media: ConfiguredMedia,
) -> Result<&'static SpaceActionDefinition, String> {
    let definition = super::require(action_id)?;
    if is_agent_visible(definition, media) {
        return Ok(definition);
    }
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
    Err(format!(
        "media-model-not-configured: configure a compatible cloud generation model in Knovum AI settings to use {}",
        definition.id
    ))
}

/// Conversational Agent surface sharing progressive discovery rules.
/// Tier 1 direct tools and Tier 2 on-demand Actions are strictly disjoint per surface
/// (One Canonical Way: no capability is advertised on two competing paths).
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AgentSurface {
    Builtin,
    DesktopMcp,
}

/// Core Space Actions exposed directly in Tier 1 on the given Agent surface.
pub(crate) fn is_tier_one(action_id: &str, surface: AgentSurface) -> bool {
    match surface {
        AgentSurface::Builtin => matches!(
            action_id,
            "list-space-resources"
                | "search-knowledge"
                | "read-node"
                | "read-node-chunks"
                | "create-node"
        ),
        AgentSurface::DesktopMcp => matches!(
            action_id,
            "list-space-resources" | "search-knowledge" | "read-node" | "read-node-chunks"
        ),
    }
}

/// Whether an Action belongs in the Tier 2 on-demand catalog for `surface`.
pub(crate) fn is_on_demand(
    action: &SpaceActionDefinition,
    surface: AgentSurface,
    media: ConfiguredMedia,
) -> bool {
    is_agent_visible(action, media) && !is_tier_one(action.id, surface)
}

/// Resolves an Action targeted by Tier 2 `list_space_actions` / `query_space_action` /
/// `invoke_space_action`, enforcing strict mutual exclusion with Tier 1 direct tools.
pub(crate) fn require_on_demand_action(
    action_id: &str,
    surface: AgentSurface,
    media: ConfiguredMedia,
) -> Result<&'static SpaceActionDefinition, String> {
    let definition = require_agent_action(action_id, media)?;
    if is_tier_one(definition.id, surface) {
        return Err(format!(
            "use-direct-tool: {} is a direct core tool; call {} directly instead",
            definition.id,
            definition.id.replace('-', "_")
        ));
    }
    Ok(definition)
}

pub(crate) fn category(action_id: &str) -> SpaceActionCategory {
    match action_id {
        "list-space-resources" | "search-knowledge" | "read-node" | "read-node-chunks" => {
            SpaceActionCategory::Reading
        }
        "create-node" | "update-node" | "delete-nodes" | "render-document" => {
            SpaceActionCategory::Content
        }
        "list-object-types"
        | "list-relations"
        | "list-provenance"
        | "list-node-annotations"
        | "list-knowledge-events"
        | "find-relation-path"
        | "commit-knowledge-changes" => SpaceActionCategory::Knowledge,
        "edit-space-structure" => SpaceActionCategory::Structure,
        "list-ai-models" | "generate-image" | "generate-video" => SpaceActionCategory::Generation,
        "add-video-subtitles" => SpaceActionCategory::VideoEditing,
        "upscale-image"
        | "generate-image-angle"
        | "remove-image-object"
        | "remove-image-background"
        | "extract-image-selection"
        | "generate-image-depth"
        | "split-image-layers"
        | "slice-sticker-sheet" => SpaceActionCategory::ImageEditing,
        "generate-document" => SpaceActionCategory::Derivation,
        _ => SpaceActionCategory::Structure,
    }
}
