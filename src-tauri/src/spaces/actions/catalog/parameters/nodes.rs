use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::spaces::{
    ingestion::contracts::WebpageSectionInput, knowledge::search_plan::SearchOutputMode,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize, Serialize, JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub(crate) enum CreateNodeKind {
    Note,
    Markdown,
    Code,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CreateNodeParameters {
    /// Target authored node kind (`note`, `markdown`, or `code`). For importing files, images, audio, video, or PDFs, use `import-resource`.
    pub(crate) kind: CreateNodeKind,
    /// Node title. Required for `note` and `markdown`; optional for `code` (falls back to `fileName`).
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Body content: plain text for `note`, Markdown for `markdown` (supports `[C1]` citations, `![alt](knovum-node://<mediaNodeId>)` embeds, and `[label](knovum-node://<nodeId>)` / `[[Title]]` internal links), or source text for `code`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 4_194_304))]
    pub(crate) content: Option<String>,
    /// Source language when `kind` is `code` (e.g. `rust`, `typescript`, `python`).
    #[serde(default)]
    #[schemars(length(min = 1, max = 64))]
    pub(crate) language: Option<String>,
    /// Optional file name when `kind` is `code`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 255))]
    pub(crate) file_name: Option<String>,
    /// Optional tags to attach to the new node (up to 64 tags, 80 characters each).
    #[serde(default)]
    #[schemars(length(max = 64))]
    pub(crate) tags: Option<Vec<String>>,
    /// Optional Section ID in this Space to place the new node inside (grid-aware with automatic frame fit).
    #[serde(default)]
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ImportResourceParameters {
    /// Absolute path to a local regular file on disk to import (image, video, audio, PDF, Office doc, spreadsheet, archive, Markdown, or source code). Mutually exclusive with `url`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 4096))]
    pub(crate) file_path: Option<String>,
    /// Public HTTP(S) URL of a remote binary or document resource (image, PDF, audio, video, archive, code, or Markdown; use `capture-webpage` for HTML webpages). Mutually exclusive with `filePath`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 2048))]
    pub(crate) url: Option<String>,
    /// Optional node title override (falls back to `fileName`, source filename, or URL segment).
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Optional display filename override (used for title fallback and file extension hints).
    #[serde(default)]
    #[schemars(length(min = 1, max = 255))]
    pub(crate) file_name: Option<String>,
    /// Optional tags to attach to the imported node (up to 64 tags, 80 characters each).
    #[serde(default)]
    #[schemars(length(max = 64))]
    pub(crate) tags: Option<Vec<String>>,
    /// Optional Section ID in this Space to place the imported node inside (grid-aware with automatic frame fit).
    #[serde(default)]
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: Option<String>,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ImportMediaKind {
    #[default]
    Video,
    Audio,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ImportMediaParameters {
    /// Streaming media webpage URL (e.g. YouTube, Bilibili, Vimeo, X, or podcast page) to download via Knovum's native media acquisition pipeline (`yt-dlp` + `ffmpeg`).
    #[schemars(length(min = 1, max = 4096))]
    pub(crate) url: String,
    /// Target media output format (`video` for MP4 video or `audio` for M4A audio; defaults to `video`).
    #[serde(default)]
    pub(crate) kind: ImportMediaKind,
    /// Optional explicit node title override; when omitted, uses the resolved media title from the platform.
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Optional tags to attach to the imported media node (up to 64 tags, 80 characters each).
    #[serde(default)]
    #[schemars(length(max = 64))]
    pub(crate) tags: Option<Vec<String>>,
    /// Optional Section ID in this Space to place the imported media node inside (grid-aware with automatic frame fit).
    #[serde(default)]
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct NodeTextEdit {
    /// Exact text to find in the current body.
    #[schemars(length(min = 1))]
    pub(crate) old_text: String,
    /// Replacement text (may be empty to delete the matched span).
    pub(crate) new_text: String,
    /// When false (default), `oldText` must match uniquely; set true to replace all occurrences.
    #[serde(default)]
    pub(crate) replace_all: bool,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct UpdateNodeParameters {
    /// Target content node ID in the current Space (any non-system node kind for metadata; `markdown`/`note` for body edits).
    #[schemars(length(min = 1, max = 128))]
    pub(crate) node_id: String,
    /// Exact `knowledgeRevision` from `read_node` or `list_nodes`. Required when updating `title`, `content`, `edits`, or tags; optional when only toggling `locked`.
    #[serde(default)]
    #[schemars(length(min = 1))]
    pub(crate) expected_knowledge_revision: Option<String>,
    /// Optional updated plain-text title (supported on any non-system node kind).
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Full replacement body for editable `markdown` or `note` nodes. Mutually exclusive with `edits`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 4_194_304))]
    pub(crate) content: Option<String>,
    /// Ordered exact search-and-replace edits on editable `markdown` or `note` nodes. Mutually exclusive with `content`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 64))]
    pub(crate) edits: Option<Vec<NodeTextEdit>>,
    /// Tags to append to the node's existing tags. Mutually exclusive with `setTags`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 64))]
    pub(crate) add_tags: Option<Vec<String>>,
    /// Tags to remove from the node's existing tags. Mutually exclusive with `setTags`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 64))]
    pub(crate) remove_tags: Option<Vec<String>>,
    /// Replace the node's complete tag list (pass an empty array to clear all tags). Mutually exclusive with `addTags`/`removeTags`.
    #[serde(default)]
    #[schemars(length(max = 64))]
    pub(crate) set_tags: Option<Vec<String>>,
    /// Optional canvas lock state (`true` to lock, `false` to unlock).
    #[serde(default)]
    pub(crate) locked: Option<bool>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct DeleteNodesParameters {
    /// Content node IDs in the current Space to remove from the canvas (undoable).
    #[schemars(length(min = 1, max = 64))]
    pub(crate) node_ids: Vec<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct MoveNodesToSpaceParameters {
    /// Domain node IDs in the current Space to move.
    #[schemars(length(min = 1, max = 64))]
    pub(crate) node_ids: Vec<String>,
    /// Target authorized Space ID (must differ from the current Space).
    #[schemars(length(min = 1, max = 128))]
    pub(crate) target_space_id: String,
    /// Optional Section ID in `targetSpaceId` to place moved nodes into (grid-aware with auto-fit).
    #[serde(default)]
    #[schemars(length(min = 1, max = 128))]
    pub(crate) target_section_id: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CaptureWebpageParameters {
    /// Webpage URL (`http://` or `https://`).
    #[schemars(length(min = 1, max = 2048))]
    pub(crate) url: String,
    /// Optional canonical URL used for deduplication.
    #[serde(default)]
    #[schemars(length(min = 1, max = 2048))]
    pub(crate) canonical_url: Option<String>,
    /// Optional explicit node title override.
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Extracted HTML page title.
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) page_title: Option<String>,
    /// Site or publication name.
    #[serde(default)]
    #[schemars(length(min = 1, max = 256))]
    pub(crate) site_name: Option<String>,
    /// Page meta description or summary.
    #[serde(default)]
    #[schemars(length(min = 1, max = 4_000))]
    pub(crate) description: Option<String>,
    /// Extracted lead preview text.
    #[serde(default)]
    #[schemars(length(min = 1, max = 64_000))]
    pub(crate) content_preview: Option<String>,
    /// Structured webpage body sections (up to 64).
    #[serde(default)]
    #[schemars(length(max = 64))]
    pub(crate) sections: Vec<WebpageSectionInput>,
    /// Optional tags to attach to the captured webpage node.
    #[serde(default)]
    #[schemars(length(max = 64))]
    pub(crate) tags: Option<Vec<String>>,
    /// Optional Section ID in this Space to place the captured webpage inside (grid-aware with auto-fit).
    #[serde(default)]
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: Option<String>,
    /// Deduplicate against canonical/normalized URLs already present in this Space (default `true`).
    #[serde(default = "default_deduplicate")]
    pub(crate) deduplicate: bool,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ListNodesParameters {
    /// Zero-based pagination offset (default `0`).
    #[serde(default)]
    #[schemars(range(min = 0))]
    pub(crate) offset: u32,
    /// Page size (`1`–`100`, default `40`).
    #[serde(default = "default_list_limit")]
    #[schemars(range(min = 1, max = 100))]
    pub(crate) limit: u8,
    /// Optional node kind filter (e.g. `markdown`, `note`, `image`, `website`, `pdf`, `code`, `video`, `file`, `object`).
    #[serde(default)]
    #[schemars(length(min = 1, max = 64))]
    pub(crate) kind: Option<String>,
    /// Optional exact tag filter.
    #[serde(default)]
    #[schemars(length(min = 1, max = 80))]
    pub(crate) tag: Option<String>,
    /// Optional Section ID filter returning nodes contained in that Section (including nested groups).
    #[serde(default)]
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct SearchNodesParameters {
    /// Hybrid semantic + keyword search query (supports `|` OR branches). Optional when `url` is provided.
    #[serde(default)]
    #[schemars(length(min = 1))]
    pub(crate) query: Option<String>,
    /// Optional URL to find canonical/normalized duplicate `website` nodes.
    #[serde(default)]
    #[schemars(length(min = 1, max = 2048))]
    pub(crate) url: Option<String>,
    /// Maximum results (`1`–`100`, default `20`).
    #[serde(default = "default_search_limit")]
    #[schemars(range(min = 1, max = 100))]
    pub(crate) limit: u8,
    /// Optional list of node IDs to restrict passage search to.
    #[serde(default)]
    pub(crate) node_ids: Option<Vec<String>>,
    /// Optional chunk roles filter (e.g. `summary`, `chapter`, `body`, `transcript`).
    #[serde(default)]
    pub(crate) roles: Option<Vec<String>>,
    /// Optional node kind filter.
    #[serde(default)]
    #[schemars(length(min = 1, max = 64))]
    pub(crate) kind: Option<String>,
    /// Optional exact tag filter.
    #[serde(default)]
    #[schemars(length(min = 1, max = 80))]
    pub(crate) tag: Option<String>,
    /// Optional Section ID filter.
    #[serde(default)]
    #[schemars(length(min = 1, max = 128))]
    pub(crate) section_id: Option<String>,
    /// Output mode: `passages` (default) for excerpts with locators/cite IDs, or `nodes` for per-node hit surveys.
    #[serde(default)]
    pub(crate) mode: SearchOutputMode,
    /// When `true` and `query` is provided, also return matching structured Knowledge Graph objects.
    #[serde(default)]
    pub(crate) include_objects: bool,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct NodeParameters {
    #[schemars(length(min = 1, max = 128))]
    pub(crate) node_id: String,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct NodeChunksParameters {
    #[schemars(length(min = 1, max = 128))]
    pub(crate) node_id: String,
    #[serde(default)]
    pub(crate) role: Option<String>,
    #[serde(default)]
    #[schemars(range(min = 0))]
    pub(crate) offset: u32,
    #[serde(default = "default_chunk_limit")]
    #[schemars(range(min = 1, max = 100))]
    pub(crate) limit: u8,
    #[serde(default)]
    pub(crate) around_chunk_id: Option<String>,
    #[serde(default)]
    #[schemars(range(min = 0, max = 25))]
    pub(crate) context_chunks: Option<u8>,
}

fn default_deduplicate() -> bool {
    true
}

fn default_list_limit() -> u8 {
    40
}

fn default_search_limit() -> u8 {
    20
}

fn default_chunk_limit() -> u8 {
    50
}
