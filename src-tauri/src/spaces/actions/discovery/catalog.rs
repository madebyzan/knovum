use serde_json::{json, Value};

use super::{is_on_demand, AgentSurface, ConfiguredMedia};
use crate::spaces::actions::{self, SpaceActionCategory, SpaceActionDefinition};

pub(crate) const FALLBACK_SUMMARY: &str = "Execute a registered Knovum Space Action.";

/// Single authoritative, model-facing summary for each Space Action, shared by
/// built-in Agent tool definitions, Desktop ACP MCP, and External MCP progressive discovery.
pub(crate) fn summary(action_id: &str) -> &'static str {
    match action_id {
        "list-nodes" => {
            "List nodes in the Space (including unindexed images, videos, files, websites, and notes) with summaries, tags, sectionId/groupId membership, lock state, and chunk counts. Supports optional kind, tag, and sectionId filters; paginate with nextOffset."
        }
        "search-nodes" => {
            "Hybrid semantic and keyword search over indexed Space nodes (single-Space or cross-Space). Supports '|' OR branches, optional kind/tag/sectionId/nodeIds/roles filters, mode='nodes' for compact per-node surveys or default mode='passages' for excerpts with locators and cite ids, optional url for canonical URL duplicate recall, and includeObjects for Knowledge Graph object recall."
        }
        "read-node" => {
            "Read a node's compact overview: semantic metadata, sectionId/groupId/locked state, structural outline (headings/sections with chunk offsets and summary/chapter chunks carrying cite ids), bounded preview for long documents, totalChunks, chunkRoles, and nextChunksOffset. Paginate body passages on demand with read_node_chunks."
        }
        "read-node-chunks" => {
            "Read a node's indexed passages in natural reading order (time, page, slide, line, or document order), filtered by role, paginated via offset/limit, or windowed around aroundChunkId + contextChunks. Every passage returns its cite id."
        }
        "get-structure" => {
            "Read the Space's canvas structure overview: current editRevision, Sections (sectionId, title, collapsed, autoLayout, locked, frame geometry, member nodeIds, groupIds), Groups (groupId, title, parent, member nodeIds), and unsectionedNodeIds."
        }
        "create-node" => {
            "Create an authored canvas node (`kind`: `note`, `markdown`, or `code`) with optional `tags` and `sectionId` (grid-aware placement). For importing files, images, audio, video, PDFs, Office docs, or archives from disk or URL, use `import-resource`. For `markdown`, supports headings, tables, callouts, KaTeX, Mermaid, trailing `[C1]` citations from passages read in this task, media embeds via `![alt](knovum-node://<mediaNodeId>)`, and internal node links via `[label](knovum-node://<nodeId>)` or `[[Title]]` (normalized to native WikiLinks with backlinks)."
        }
        "update-node" => {
            "Update metadata (`title`, `addTags`/`removeTags`/`setTags`, `locked`) on any non-system node kind, or edit body (`content` or surgical `edits`) on editable `markdown` and `note` nodes using optimistic concurrency (`expectedKnowledgeRevision` from `read_node`). Markdown body supports `![alt](knovum-node://<mediaNodeId>)` media embeds and `[label](knovum-node://<nodeId>)` / `[[Title]]` internal node links."
        }
        "delete-nodes" => {
            "Delete one or more unlocked canvas content nodes by `nodeIds` in the current Space, preserving full canvas Undo history."
        }
        "move-nodes-to-space" => {
            "Move one or more unlocked nodes from the current Space into another authorized `targetSpaceId` (with optional `targetSectionId`), preserving cross-Space Undo history."
        }
        "capture-webpage" => {
            "Capture a structured webpage into the Space with URL normalization, canonical URL deduplication (`deduplicate`, default true), optional `tags`, and optional `sectionId`."
        }
        "import-resource" => {
            "Import any local regular file (`filePath`) or remote public HTTP(S) asset (`url`) into Knovum's managed Space storage with automatic resource classification (`image`, `video`, `audio`, `code`, `markdown`, or `file` for PDFs, Office docs, spreadsheets, and archives), SHA-256 revisioning, optional `title`/`fileName`/`tags`, and optional `sectionId` (grid-aware placement + auto-fit). Use `capture-webpage` for HTML webpages and `import-media` for streaming media platforms (YouTube, Bilibili, etc.)."
        }
        "import-media" => {
            "Asynchronously download and package a streaming video or audio URL (YouTube, Bilibili, Vimeo, X, podcasts, etc.) via Knovum's native `yt-dlp` + `ffmpeg` media pipeline, creating a playable native `video` or `audio` node with thumbnail, metadata, optional `tags`/`sectionId`, and automatic local transcription/indexing."
        }
        "create-section" => {
            "Create a canvas Section (`title`, optional `nodeIds` to wrap immediately, optional `autoLayout`). Omit `nodeIds` for an auto-placed empty Section."
        }
        "update-section" => {
            "Update an existing Section's `title`, `collapsed`, `autoLayout`, `locked`, or `fit` its frame tightly around its children."
        }
        "dissolve-section" => {
            "Dissolve a Section by `sectionId`, promoting all child nodes to the root canvas at their current positions (undoable)."
        }
        "move-nodes-to-section" => {
            "Move domain `nodeIds` into a target `sectionId` (grid-aware placement + automatic frame fit) or pass `sectionId: null` to move nodes out to the root canvas."
        }
        "create-group" => {
            "Group two or more sibling domain `nodeIds` (sharing the same parent) under a titled canvas Group."
        }
        "update-group" => "Update an existing Group's `title` or `locked` state.",
        "dissolve-group" => {
            "Dissolve a Group by `groupId`, preserving all member nodes under the Group's parent (undoable)."
        }
        "arrange-nodes" => {
            "Arrange sibling `nodeIds`, sibling `sectionIds` (in exact caller order), or all direct children of a single `sectionId` into a clean `grid`, `row`, or `column` layout (auto-fitting the Section frame when `sectionId` is given)."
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
        "list-knowledge-health" => {
            "Inspect Knowledge Graph health issues in the Space: unsupported claims, contradicted claims, ungrounded evidence, answered open questions, and stale provenance."
        }
        "review-provenance" => {
            "Review an active provenance record by `provenanceId`: `reverify` against the source node's current revision (superseding stale provenance) or `invalidate` it."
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
        "translate-document" => {
            "Translate an existing Space document, note, webpage, or extracted file node into a target language while preserving structure, tables, code blocks, formulas, links, wikilinks, and citations, publishing a linked translated copy in the source node's format."
        }
        _ => FALLBACK_SUMMARY,
    }
}

/// Compact catalog descriptor for progressive discovery (no parameter schema payload).
pub(crate) fn compact_descriptor(definition: &SpaceActionDefinition) -> Value {
    json!({
        "id": definition.id,
        "category": definition.category,
        "impact": definition.impact,
        "executionMode": definition.execution_mode,
        "scope": definition.scope,
        "inputRoles": definition.input_roles,
        "minInputs": definition.min_inputs,
        "outputContract": definition.output_contract,
        "summary": summary(definition.id),
    })
}

#[derive(Clone, Copy)]
pub(crate) enum CatalogEntryFormat {
    Compact,
    Specification,
}

pub(crate) fn catalog_entries<'a>(
    definitions: impl IntoIterator<Item = &'a SpaceActionDefinition>,
    category_filter: Option<SpaceActionCategory>,
    format: CatalogEntryFormat,
) -> Vec<Value> {
    definitions
        .into_iter()
        .filter(|definition| category_filter.is_none_or(|expected| definition.category == expected))
        .map(|definition| match format {
            CatalogEntryFormat::Compact => compact_descriptor(definition),
            CatalogEntryFormat::Specification => action_specification(definition),
        })
        .collect()
}

/// Generates a minimal, zero-schema capability index of Tier 2 on-demand Space Actions grouped
/// by category so Agents know exact Action IDs immediately without a blind discovery round-trip
/// while keeping Tier 1 schemas stable for Prompt Cache hits.
pub(crate) fn capability_index(media: ConfiguredMedia, surface: AgentSurface<'_>) -> String {
    const CATEGORIES: &[SpaceActionCategory] = &[
        SpaceActionCategory::Reading,
        SpaceActionCategory::Content,
        SpaceActionCategory::Structure,
        SpaceActionCategory::Knowledge,
        SpaceActionCategory::Generation,
        SpaceActionCategory::ImageEditing,
        SpaceActionCategory::VideoEditing,
        SpaceActionCategory::Derivation,
    ];

    let mut groups = Vec::new();
    for &cat in CATEGORIES {
        let ids: Vec<&str> = actions::definitions()
            .iter()
            .filter(|def| is_on_demand(def, surface, media) && def.category == cat)
            .map(|def| def.id)
            .collect();
        if !ids.is_empty() {
            groups.push(format!("{}: {}", cat.as_str(), ids.join(", ")));
        }
    }
    groups.join("; ")
}

/// Full on-demand Action specification returned when an Agent inspects specific Action(s).
pub(crate) fn action_specification(definition: &SpaceActionDefinition) -> Value {
    let mut specification = compact_descriptor(definition);
    specification["parametersSchema"] = actions::parameter_schema(definition);
    if let Some(collection) = definition.collection_input {
        specification["collectionInput"] = json!({
            "kind": collection.kind,
            "role": collection.role,
            "maxItems": collection.max_items,
        });
    }
    specification
}
