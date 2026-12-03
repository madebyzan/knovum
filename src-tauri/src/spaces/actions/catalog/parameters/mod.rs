#![allow(dead_code)] // These structs are the source of generated JSON Schemas.

mod image_transforms;
pub(super) use image_transforms::image_transform;

use std::sync::OnceLock;

use schemars::{schema_for, JsonSchema};
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub(crate) mod media;

pub(super) use media::{image, video};

macro_rules! schema {
    ($name:ident, $type:ty) => {
        pub(super) fn $name() -> &'static Value {
            static SCHEMA: OnceLock<Value> = OnceLock::new();
            SCHEMA.get_or_init(|| {
                serde_json::to_value(schema_for!($type))
                    .expect("Space Action schema must serialize")
            })
        }
    };
}

/// Binary or plain-text document format produced by deterministic document rendering.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize, JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub(crate) enum RenderDocumentFormat {
    Pdf,
    Docx,
    Pptx,
    Txt,
    Html,
}

impl RenderDocumentFormat {
    pub(crate) const fn document_format(self) -> crate::documents::generation::DocumentFormat {
        use crate::documents::generation::DocumentFormat;
        match self {
            Self::Pdf => DocumentFormat::Pdf,
            Self::Docx => DocumentFormat::Docx,
            Self::Pptx => DocumentFormat::Pptx,
            Self::Txt => DocumentFormat::Text,
            Self::Html => DocumentFormat::Html,
        }
    }

    pub(crate) const fn extension(self) -> &'static str {
        self.document_format().extension()
    }
}

/// Output format for `generate-document`: editable Markdown or a rendered document asset.
#[derive(
    Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize, JsonSchema, ts_rs::TS,
)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub(crate) enum DocumentOutputFormat {
    #[default]
    Markdown,
    Pdf,
    Docx,
    Pptx,
    Txt,
}

impl DocumentOutputFormat {
    pub(crate) const fn render_format(self) -> Option<RenderDocumentFormat> {
        match self {
            Self::Markdown => None,
            Self::Pdf => Some(RenderDocumentFormat::Pdf),
            Self::Docx => Some(RenderDocumentFormat::Docx),
            Self::Pptx => Some(RenderDocumentFormat::Pptx),
            Self::Txt => Some(RenderDocumentFormat::Txt),
        }
    }
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct PurposeParameters {
    #[schemars(length(min = 1, max = 512))]
    title: String,
    #[schemars(length(min = 1))]
    purpose: String,
    #[serde(default)]
    output_format: DocumentOutputFormat,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RenderDocumentParameters {
    /// Target rendered file format (`pdf`, `docx`, `pptx`, `txt`, or `html`).
    pub(crate) format: RenderDocumentFormat,
    /// Output title. Required when rendering inline `markdown`; overrides the source node title when provided.
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Inline Markdown to render directly without an existing source node. Mutually exclusive with `inputNodeIds`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 4_194_304))]
    pub(crate) markdown: Option<String>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize, JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub(crate) enum CreateNodeKind {
    Note,
    Markdown,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CreateNodeParameters {
    pub(crate) kind: CreateNodeKind,
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: String,
    #[schemars(length(min = 1, max = 4_194_304))]
    pub(crate) content: String,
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
    /// Target editable `markdown` or `note` node ID in the current Space.
    #[schemars(length(min = 1))]
    pub(crate) node_id: String,
    /// Exact `knowledgeRevision` from `read_node`, preventing overwrites of concurrent edits.
    #[schemars(length(min = 1))]
    pub(crate) expected_knowledge_revision: String,
    /// Optional updated plain-text title. Omit to keep the current title.
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
    /// Full replacement body (Markdown for `markdown`, plain text for `note`). Mutually exclusive with `edits`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 4_194_304))]
    pub(crate) content: Option<String>,
    /// Ordered exact search-and-replace edits on the current body. Mutually exclusive with `content`.
    #[serde(default)]
    #[schemars(length(min = 1, max = 64))]
    pub(crate) edits: Option<Vec<NodeTextEdit>>,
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
pub(super) struct KnowledgeChangesParameters {
    operations: Vec<crate::spaces::knowledge::change_commit::KnowledgeChange>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct SpaceEditParameters {
    expected_edit_revision: u64,
    command: Value,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct SearchParameters {
    #[schemars(length(min = 1))]
    pub(crate) query: String,
    #[schemars(range(min = 1, max = 100))]
    pub(crate) limit: u8,
    #[serde(default)]
    pub(crate) node_ids: Option<Vec<String>>,
    #[serde(default)]
    pub(crate) roles: Option<Vec<String>>,
    #[serde(default)]
    pub(crate) mode: crate::spaces::queries::knowledge_projection::SearchOutputMode,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ContentsParameters {
    #[schemars(range(min = 0))]
    pub(crate) offset: u32,
    #[schemars(range(min = 1, max = 100))]
    pub(crate) limit: u8,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct NodeParameters {
    #[schemars(length(min = 1))]
    pub(crate) node_id: String,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct NodeChunksParameters {
    #[schemars(length(min = 1))]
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

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RelationsParameters {
    #[serde(default)]
    pub(crate) node_id: Option<String>,
    #[serde(default)]
    pub(crate) kind: Option<String>,
    #[serde(default = "default_chunk_limit")]
    #[schemars(range(min = 1, max = 200))]
    pub(crate) limit: u8,
}

fn default_chunk_limit() -> u8 {
    50
}

fn default_event_limit() -> u8 {
    30
}

fn default_path_depth() -> u8 {
    6
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ProvenanceParameters {
    #[schemars(length(min = 1))]
    pub(crate) target_kind: String,
    #[schemars(length(min = 1))]
    pub(crate) target_id: String,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct KnowledgeEventsParameters {
    #[serde(default)]
    pub(crate) entity_kind: Option<String>,
    #[serde(default)]
    pub(crate) entity_id: Option<String>,
    #[serde(default = "default_event_limit")]
    #[schemars(range(min = 1, max = 200))]
    pub(crate) limit: u8,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RelationPathParameters {
    #[schemars(length(min = 1))]
    pub(crate) source_id: String,
    #[schemars(length(min = 1))]
    pub(crate) target_id: String,
    #[serde(default = "default_path_depth")]
    #[schemars(range(min = 1, max = 12))]
    pub(crate) max_depth: u8,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct AiModelsParameters {
    #[serde(default)]
    pub(crate) capability: Option<crate::ai::contracts::ExecutionCapability>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct EmptyParameters {}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct ImageLayersParameters {
    #[schemars(length(min = 1, max = 512))]
    title: String,
    models: crate::spaces::derivation::image_layers::ImageLayersModels,
}

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct SubtitleParameters {
    transcription_model: crate::local_resources::model_catalog::LocalModelId,
}

schema!(purpose, PurposeParameters);
schema!(render_document, RenderDocumentParameters);
schema!(create_node, CreateNodeParameters);
schema!(update_node, UpdateNodeParameters);
schema!(delete_nodes, DeleteNodesParameters);
schema!(knowledge_changes, KnowledgeChangesParameters);
schema!(space_edit, SpaceEditParameters);
schema!(contents, ContentsParameters);
schema!(search, SearchParameters);
schema!(node, NodeParameters);
schema!(node_chunks, NodeChunksParameters);
schema!(relations, RelationsParameters);
schema!(provenance, ProvenanceParameters);
schema!(knowledge_events, KnowledgeEventsParameters);
schema!(relation_path, RelationPathParameters);
schema!(ai_models, AiModelsParameters);
schema!(empty, EmptyParameters);
schema!(image_layers, ImageLayersParameters);
schema!(subtitles, SubtitleParameters);
