use serde_json::{json, Value};

use super::{category, is_on_demand, AgentSurface, ConfiguredMedia, SpaceActionCategory};
use crate::spaces::actions::{self, SpaceActionDefinition};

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

#[derive(Clone, Copy)]
pub(crate) enum CatalogEntryFormat {
    Compact,
    Specification { include_agent_envelope: bool },
}

pub(crate) fn catalog_entries<'a>(
    definitions: impl IntoIterator<Item = &'a SpaceActionDefinition>,
    category_filter: Option<SpaceActionCategory>,
    format: CatalogEntryFormat,
) -> Vec<Value> {
    definitions
        .into_iter()
        .filter(|definition| {
            category_filter.is_none_or(|expected| category(definition.id) == expected)
        })
        .map(|definition| match format {
            CatalogEntryFormat::Compact => compact_descriptor(definition),
            CatalogEntryFormat::Specification {
                include_agent_envelope,
            } => action_specification(definition, include_agent_envelope),
        })
        .collect()
}

/// Generates a minimal, zero-schema capability index (~45 tokens) of Tier 2 on-demand
/// Space Actions grouped by category so Agents know exact Action IDs immediately without
/// a blind discovery round-trip while keeping Tier 1 schemas stable for Prompt Cache hits.
pub(crate) fn capability_index(media: ConfiguredMedia, surface: AgentSurface) -> String {
    let categories: &[SpaceActionCategory] = match surface {
        AgentSurface::DesktopMcp | AgentSurface::Builtin => &[
            SpaceActionCategory::Content,
            SpaceActionCategory::Knowledge,
            SpaceActionCategory::Structure,
            SpaceActionCategory::Generation,
        ],
    };

    let mut groups = Vec::new();
    for &cat in categories {
        let ids: Vec<&str> = actions::definitions()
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
    let mut schema = actions::parameter_schema(definition);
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

/// Full on-demand Action specification returned when an Agent inspects specific Action(s).
pub(crate) fn action_specification(
    definition: &SpaceActionDefinition,
    include_agent_envelope: bool,
) -> Value {
    let mut specification = compact_descriptor(definition);
    specification["parametersSchema"] = parameter_schema(definition, include_agent_envelope);
    if let Some(collection) = definition.collection_input {
        specification["collectionInput"] = json!({
            "kind": collection.kind,
            "role": collection.role,
            "maxItems": collection.max_items,
        });
    }
    specification
}
