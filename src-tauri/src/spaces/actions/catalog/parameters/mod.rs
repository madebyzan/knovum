#![allow(dead_code)] // These structs are the source of generated JSON Schemas.

mod image_transforms;
mod knowledge;
pub(crate) mod media;
mod nodes;
mod structure;

use std::sync::LazyLock;

use schemars::{schema_for, JsonSchema};
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub(super) use image_transforms::image_transform;
pub(crate) use knowledge::{
    AiModelsParameters, KnowledgeEventsParameters, KnowledgeHealthParameters, ProvenanceParameters,
    ProvenanceReviewDecision, RelationPathParameters, RelationsParameters,
    ReviewProvenanceParameters,
};
pub(super) use media::{image, video};
pub(crate) use nodes::{
    CaptureWebpageParameters, CreateNodeKind, CreateNodeParameters, DeleteNodesParameters,
    ListNodesParameters, MoveNodesToSpaceParameters, NodeChunksParameters, NodeParameters,
    NodeTextEdit, SearchNodesParameters, UpdateNodeParameters,
};
pub(crate) use structure::{
    ArrangeNodesParameters, CreateGroupParameters, CreateSectionParameters,
    DissolveGroupParameters, DissolveSectionParameters, MoveNodesToSectionParameters,
    UpdateGroupParameters, UpdateSectionParameters,
};

macro_rules! schema {
    ($name:ident, $type:ty) => {
        pub(super) fn $name() -> &'static Value {
            static SCHEMA: LazyLock<Value> = LazyLock::new(|| {
                serde_json::to_value(schema_for!($type))
                    .expect("Space Action schema must serialize")
            });
            &SCHEMA
        }
    };
}

/// Binary or plain-text document format produced by deterministic document rendering.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize, JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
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
#[ts(export_to = "spaces/")]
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

#[derive(Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct TranslateDocumentParameters {
    /// Target language code (`zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `de`, `es`, `pt`, `it`, `ru`, `ar`).
    #[schemars(length(min = 2, max = 16))]
    pub(crate) target_language: String,
    /// Optional source language code or `auto` for automatic detection.
    #[serde(default)]
    #[schemars(length(min = 2, max = 16))]
    pub(crate) source_language: Option<String>,
    /// Output format: editable Markdown (default) or a rendered document asset (`pdf`, `docx`, `pptx`, `txt`).
    #[serde(default)]
    pub(crate) output_format: DocumentOutputFormat,
    /// Keep segments already in the target language untouched in mixed-language documents (default `true`).
    #[serde(default = "default_preserve_target_language_segments")]
    pub(crate) preserve_target_language_segments: bool,
    /// Optional explicit output title; when omitted, the source title is translated automatically.
    #[serde(default)]
    #[schemars(length(min = 1, max = 512))]
    pub(crate) title: Option<String>,
}

fn default_preserve_target_language_segments() -> bool {
    true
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
schema!(translate_document, TranslateDocumentParameters);
schema!(create_node, CreateNodeParameters);
schema!(update_node, UpdateNodeParameters);
schema!(delete_nodes, DeleteNodesParameters);
schema!(move_nodes_to_space, MoveNodesToSpaceParameters);
schema!(capture_webpage, CaptureWebpageParameters);
schema!(create_section, CreateSectionParameters);
schema!(update_section, UpdateSectionParameters);
schema!(dissolve_section, DissolveSectionParameters);
schema!(move_nodes_to_section, MoveNodesToSectionParameters);
schema!(create_group, CreateGroupParameters);
schema!(update_group, UpdateGroupParameters);
schema!(dissolve_group, DissolveGroupParameters);
schema!(arrange_nodes, ArrangeNodesParameters);
schema!(knowledge_changes, knowledge::KnowledgeChangesParameters);
schema!(list_nodes, ListNodesParameters);
schema!(search_nodes, SearchNodesParameters);
schema!(node, NodeParameters);
schema!(node_chunks, NodeChunksParameters);
schema!(relations, RelationsParameters);
schema!(provenance, ProvenanceParameters);
schema!(knowledge_events, KnowledgeEventsParameters);
schema!(relation_path, RelationPathParameters);
schema!(knowledge_health, KnowledgeHealthParameters);
schema!(review_provenance, ReviewProvenanceParameters);
schema!(ai_models, AiModelsParameters);
schema!(empty, EmptyParameters);
schema!(image_layers, ImageLayersParameters);
schema!(subtitles, SubtitleParameters);
