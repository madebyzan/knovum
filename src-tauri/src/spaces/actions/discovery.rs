use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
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

/// Single authoritative, model-facing summary for each Space Action, shared by
/// built-in Agent tool definitions and MCP progressive discovery.
pub(crate) fn summary(action_id: &str) -> &'static str {
    match action_id {
        "list-space-resources" => {
            "List canvas resources in the Space (including unindexed images, videos, files, and notes) with metadata, truncated summaries, and chunk counts. Paginate with nextOffset."
        }
        "search-knowledge" => {
            "Hybrid semantic and keyword search over indexed Space content. Supports '|' OR branches, optional nodeIds/roles filters, mode='nodes' for Space-wide per-node hit surveys, or default mode='passages' for excerpts with locators and cite ids."
        }
        "read-node" => {
            "Read a node's compact overview: semantic metadata, structural outline (headings/sections with chunk offsets and summary/chapter chunks carrying cite ids), bounded preview for long documents, totalChunks, chunkRoles, and nextChunksOffset. Paginate body passages on demand with read_node_chunks."
        }
        "read-node-chunks" => {
            "Read a node's indexed passages in natural reading order (time, page, slide, line, or document order), filtered by role, paginated via offset/limit, or windowed around aroundChunkId + contextChunks. Every passage returns its cite id."
        }
        "create-node" => {
            "Create an editable canvas node (`kind: \"note\"` for a plain editable note, or `kind: \"markdown\"` for a rich grounded Markdown document supporting headings, tables, callouts, KaTeX, Mermaid, trailing [C1] citations from passages read in this task, and embedding Space image/video nodes via ![caption](knovum-node://<mediaNodeId>))."
        }
        "update-node" => {
            "Edit an existing editable canvas node (`markdown` or `note`) with optimistic concurrency (`expectedKnowledgeRevision` from read_node). Use targeted `edits` for wording/structure revisions on a grounded Markdown document (preserving existing citations), or `content` when rewriting a document with newly cited [C1] passages from this task."
        }
        "delete-nodes" => {
            "Delete one or more unlocked canvas content nodes by `nodeIds` in the current Space, preserving full canvas Undo history."
        }
        "edit-space-structure" => {
            "Apply an optimistic-concurrency canvas layout or structure edit command using expectedEditRevision."
        }
        "list-object-types" => {
            "List system and custom structured knowledge object types (Claim, Decision, Question, Evidence, Concept, Experiment), required fields, valid statuses, and relation kinds for commit-knowledge-changes."
        }
        "list-relations" => {
            "List active and contested knowledge relations in the Space, optionally filtered by nodeId or relation kind."
        }
        "list-provenance" => "List source provenance records attached to one node or relation.",
        "list-node-annotations" => {
            "List user highlights, comments, area marks, and ink annotations attached to one Space node (PDF pages, spreadsheet ranges, or documents)."
        }
        "list-knowledge-events" => {
            "Read temporal audit history for a Space or a specific knowledge entity."
        }
        "find-relation-path" => {
            "Find the shortest active or contested relation path between two nodes."
        }
        "commit-knowledge-changes" => {
            "Atomically create or update structured knowledge objects (Decision, Question, Claim, Evidence, Concept, Experiment), create or update relations, and attach provenance (prefer add-cited-provenance with citeId)."
        }
        "list-ai-models" => {
            "List configured AI models (connectionId, modelId, capabilities, defaultFor, and image/video ModelSpec inputModes, aspectRatios, durationsSeconds, maxReferenceImages)."
        }
        "generate-image" => {
            "Generate an image, visualization, illustration, or companion visual from a prompt and/or selected Space resources and publish it as an Image node."
        }
        "generate-video" => {
            "Generate a video from a prompt, document, or ordered image sequence and publish it as a Video node."
        }
        "add-video-subtitles" => {
            "Add subtitles to one video using existing timed cues or local speech recognition and publish a new Video node."
        }
        "upscale-image" => "Upscale one source image to a higher target long-edge resolution.",
        "generate-image-angle" => "Generate a new camera or subject viewpoint from one source image.",
        "remove-image-object" => "Remove masked or selected objects from one source image.",
        "remove-image-background" => "Remove the background from one source image.",
        "extract-image-selection" => "Extract a selected foreground object from one source image.",
        "generate-image-depth" => "Estimate a relative inverse depth map from one source image.",
        "split-image-layers" => {
            "Separate one picture into depth layers with local models (each subject far-to-near plus completed backdrop), publishing each layer as its own image."
        }
        "slice-sticker-sheet" => {
            "Slice a grid sticker sheet on a plain backdrop into individual 240x240 transparent sticker images without requiring a model."
        }
        "generate-document" => {
            "Generate a grounded document from selected knowledge resources in editable Markdown or rendered file format (pdf, docx, pptx, txt)."
        }
        "render-document" => {
            "Deterministically render an existing Space document/note node (passed via inputNodeIds) or inline Markdown into a downloadable file asset node (pdf, docx, pptx, txt, or html) on the canvas."
        }
        _ => "Execute a registered Knovum Space Action.",
    }
}

/// Compact catalog descriptor for progressive discovery (no parameter schema payload).
pub(crate) fn compact_descriptor(definition: &SpaceActionDefinition) -> Value {
    json!({
        "id": definition.id,
        "category": category(definition.id),
        "impact": definition.impact,
        "executionMode": definition.execution_mode,
        "inputRoles": definition.input_roles,
        "minInputs": definition.min_inputs,
        "outputContract": definition.output_contract,
        "summary": summary(definition.id),
    })
}

pub(crate) fn catalog_entries<'a>(
    definitions: impl IntoIterator<Item = &'a SpaceActionDefinition>,
    category_filter: Option<SpaceActionCategory>,
    include_schemas: bool,
    include_agent_envelope: bool,
) -> Vec<Value> {
    definitions
        .into_iter()
        .filter(|definition| {
            category_filter.is_none_or(|expected| category(definition.id) == expected)
        })
        .map(|definition| {
            if include_schemas {
                action_detail(definition, include_agent_envelope)
            } else {
                compact_descriptor(definition)
            }
        })
        .collect()
}

/// Generates a minimal, zero-schema capability index (~45 tokens) of Tier 2 on-demand
/// Space Actions grouped by category so Agents know exact Action IDs immediately without
/// a blind discovery round-trip while keeping Tier 1 schemas stable for Prompt Cache hits.
pub(crate) fn capability_index(media: ConfiguredMedia, surface: AgentSurface) -> String {
    let categories: &[SpaceActionCategory] = match surface {
        AgentSurface::DesktopMcp => &[
            SpaceActionCategory::Content,
            SpaceActionCategory::Knowledge,
            SpaceActionCategory::Structure,
            SpaceActionCategory::Generation,
        ],
        AgentSurface::Builtin => &[
            SpaceActionCategory::Content,
            SpaceActionCategory::Knowledge,
            SpaceActionCategory::Structure,
            SpaceActionCategory::Generation,
        ],
    };

    let mut groups = Vec::new();
    for &cat in categories {
        let ids: Vec<&str> = super::definitions()
            .iter()
            .filter(|def| is_on_demand(def, surface, media) && category(def.id) == cat)
            .map(|def| def.id)
            .collect();
        if !ids.is_empty() {
            groups.push(format!("{}: {}", cat.as_str(), ids.join(", ")));
        }
    }
    groups.join("; ")
}

/// Builds the full parameter JSON Schema for one Space Action. When `include_agent_envelope`
/// is true (built-in Agent), includes `inputNodeIds` and `modelTarget` envelope fields.
pub(crate) fn parameter_schema(
    definition: &SpaceActionDefinition,
    include_agent_envelope: bool,
) -> Value {
    let mut schema = super::parameter_schema(definition);
    if !include_agent_envelope {
        return schema;
    }
    let object = schema
        .as_object_mut()
        .expect("generated Action schema must be an object");
    let properties = object.entry("properties").or_insert_with(|| json!({}));
    let properties = properties
        .as_object_mut()
        .expect("generated Action properties must be an object");
    if !definition.input_roles.is_empty() {
        properties.insert(
            "inputNodeIds".into(),
            json!({
                "type": "array",
                "items": {"type": "string", "minLength": 1},
                "minItems": definition.min_inputs,
                "maxItems": 64,
                "description": "Exact source resource IDs in primary-first order."
            }),
        );
    }
    if definition.routing_purpose.is_some() {
        properties.insert(
            "modelTarget".into(),
            json!({
                "type": "object",
                "description": "Optional non-default model from list-ai-models when the task needs a specific model or input mode (e.g. first-last-frame, multi-reference, or a user-named model). Omit to use the configured default.",
                "properties": {
                    "connectionId": {"type": "string", "minLength": 1},
                    "modelId": {"type": "string", "minLength": 1}
                },
                "required": ["connectionId", "modelId"],
                "additionalProperties": false
            }),
        );
    }
    if definition.min_inputs > 0 {
        object
            .entry("required")
            .or_insert_with(|| json!([]))
            .as_array_mut()
            .expect("generated required must be an array")
            .push(Value::String("inputNodeIds".into()));
    }
    schema
}

/// Full on-demand Action detail returned when an Agent inspects specific Action(s).
pub(crate) fn action_detail(
    definition: &SpaceActionDefinition,
    include_agent_envelope: bool,
) -> Value {
    let mut detail = compact_descriptor(definition);
    detail["parametersSchema"] = parameter_schema(definition, include_agent_envelope);
    if let Some(collection) = definition.collection_input {
        detail["collectionInput"] = json!({
            "kind": collection.kind,
            "role": collection.role,
            "maxItems": collection.max_items,
        });
    }
    detail
}
