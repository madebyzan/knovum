use crate::contracts::EditorTransformAction;
use crate::contracts::TaskTargetSelection;
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EditorContextReference {
    pub node_id: String,
    pub title: String,
    pub excerpt: String,
}

#[derive(Debug, Clone, Default, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EditorDocumentContext {
    #[serde(default)]
    #[ts(optional)]
    pub document_title: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub section_heading: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub preceding_text: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub following_text: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub references: Option<Vec<EditorContextReference>>,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EditorTransformCommandRequest {
    pub target: TaskTargetSelection,
    pub action: EditorTransformAction,
    pub text: String,
    #[serde(default)]
    #[ts(optional)]
    pub instruction: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub context: Option<EditorDocumentContext>,
    #[serde(default)]
    #[ts(optional)]
    pub previous_draft: Option<String>,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TranslationCommandRequest {
    pub execution_target: TaskTargetSelection,
    pub text: String,
    pub target_language: String,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub enum NarrationPreparationMode {
    Clean,
    Adapt,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NarrationPreparationCommandRequest {
    pub target: TaskTargetSelection,
    pub mode: NarrationPreparationMode,
    pub text: String,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum SocialPostAuthorKind {
    UserNote,
    QuotedSource,
    LinkedEvidence,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum SocialPostTone {
    Insightful,
    Conversational,
    Analytical,
    Storytelling,
    Technical,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum SocialPostLength {
    Concise,
    Standard,
    Deep,
}

#[derive(Debug, Clone, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SocialPostSourceCitation {
    pub label: String,
    #[serde(default)]
    #[ts(optional)]
    pub url: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SocialPostSourceFragment {
    pub node_id: String,
    pub title: String,
    pub author_kind: SocialPostAuthorKind,
    pub content: String,
    #[serde(default)]
    pub citations: Vec<SocialPostSourceCitation>,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SocialPostGenerationCommandRequest {
    pub target: TaskTargetSelection,
    pub platform_id: String,
    pub platform_guide: String,
    pub tone: SocialPostTone,
    pub length: SocialPostLength,
    pub target_language: String,
    pub include_citations: bool,
    #[serde(default)]
    #[ts(optional)]
    pub audience: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub custom_instruction: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub previous_draft: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub visual_asset_path: Option<String>,
    pub sources: Vec<SocialPostSourceFragment>,
}
