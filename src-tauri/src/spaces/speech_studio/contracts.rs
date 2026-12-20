use serde::{Deserialize, Serialize};

pub(super) const WORKFLOW: &str = "speech_project_generation_v1";

pub(crate) use knovum_media::media::speech_voice::{
    parse_synthesis_config, VoiceExecution, VoiceSynthesisConfig,
};
pub use knovum_media::media::speech_voice::{SpeechAudioOutput, VoiceLibraryRevision};

#[derive(Debug, sqlx::FromRow)]
pub(crate) struct VoiceLibraryRevisionRow {
    profile_id: String,
    name: String,
    source_kind: String,
    revision_id: String,
    revision: i64,
    is_active: bool,
    reference_text: Option<String>,
    engine_id: String,
    model_spec_id: String,
    language: String,
    preset_voice_id: Option<String>,
    archived_at: Option<i64>,
    updated_at: i64,
}

impl VoiceLibraryRevisionRow {
    pub(crate) fn into_revision(self) -> VoiceLibraryRevision {
        VoiceLibraryRevision {
            profile_id: self.profile_id,
            name: self.name,
            source_kind: self.source_kind,
            revision_id: self.revision_id,
            revision: self.revision,
            is_active: self.is_active,
            supports_delivery_instruction: false,
            reference_text: self.reference_text,
            engine_id: self.engine_id,
            model_spec_id: self.model_spec_id,
            language: self.language,
            preset_voice_id: self.preset_voice_id,
            archived_at: self.archived_at,
            updated_at: self.updated_at,
        }
        .read()
    }
}

#[derive(Debug, sqlx::FromRow)]
pub(crate) struct VoiceExecutionRow {
    revision_id: String,
    source_kind: String,
    engine_id: String,
    model_spec_id: String,
    language: String,
    preset_voice_id: Option<String>,
    reference_asset_id: Option<String>,
    reference_source_revision: Option<String>,
    reference_text: Option<String>,
    design_description: Option<String>,
    synthesis_config: String,
}

impl From<VoiceExecutionRow> for VoiceExecution {
    fn from(row: VoiceExecutionRow) -> Self {
        Self {
            revision_id: row.revision_id,
            source_kind: row.source_kind,
            engine_id: row.engine_id,
            model_spec_id: row.model_spec_id,
            language: row.language,
            preset_voice_id: row.preset_voice_id,
            reference_asset_id: row.reference_asset_id,
            reference_source_revision: row.reference_source_revision,
            reference_text: row.reference_text,
            design_description: row.design_description,
            synthesis_config: row.synthesis_config,
        }
    }
}

#[derive(Clone, Copy)]
pub(super) struct ProjectRevisionIdentity<'a> {
    pub project_id: &'a str,
    pub revision_id: &'a str,
}

fn empty_object() -> serde_json::Value {
    serde_json::json!({})
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct CreateSpeechProjectRequest {
    pub space_id: String,
    pub source_node_id: String,
    pub project_type: String,
    pub title: String,
    #[serde(default = "empty_object")]
    pub output_config: serde_json::Value,
}

#[derive(Debug, Serialize, sqlx::FromRow, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechProjectOverview {
    pub id: String,
    pub space_id: String,
    pub source_node_id: String,
    pub project_type: String,
    pub title: String,
    pub active_revision_id: String,
    pub active_revision: i64,
    pub segment_count: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub active_run_id: Option<String>,
    pub updated_at: i64,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SaveSpeechProjectRevisionRequest {
    pub project_id: String,
    pub expected_revision: i64,
    pub source_revision: String,
    #[serde(default = "empty_object")]
    pub pronunciation_lexicon: serde_json::Value,
    #[serde(default = "empty_object")]
    pub output_config: serde_json::Value,
    pub segments: Vec<SpeechSegmentInput>,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechSegmentInput {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub chapter_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub speaker_key: Option<String>,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub delivery_instruction: Option<String>,
    pub voice_revision_id: String,
    pub language: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub target_start_ms: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub target_end_ms: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub source_segment_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub source_segment_revision: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub source_text: Option<String>,
}

#[derive(Debug, Serialize, sqlx::FromRow, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechSegment {
    pub id: String,
    pub ordinal: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub chapter_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub speaker_key: Option<String>,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub delivery_instruction: Option<String>,
    pub normalized_text: String,
    pub voice_revision_id: String,
    pub language: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub target_start_ms: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub target_end_ms: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub source_segment_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub source_segment_revision: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub source_text: Option<String>,
    pub state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub state_reason: Option<String>,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct GenerateSpeechProjectRequest {
    pub request_id: String,
    pub project_id: String,
    pub expected_revision: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechSegmentRenderOutput {
    pub segment_id: String,
    pub path: String,
    pub sha256: String,
    pub sample_rate: u32,
    pub sample_count: u64,
    pub cached: bool,
}

#[derive(Debug, sqlx::FromRow)]
pub(super) struct CachedSpeechRender {
    pub id: String,
    pub path: String,
    pub sha256: String,
    pub sample_rate: i64,
    pub sample_count: i64,
}

#[derive(Debug, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechProjectRenderOutput {
    pub project_id: String,
    pub revision: i64,
    pub renders: Vec<SpeechSegmentRenderOutput>,
    pub output: SpeechAudioOutput,
}

#[derive(Debug, sqlx::FromRow)]
pub(super) struct SpeechSegmentExecution {
    pub id: String,
    pub normalized_text: String,
    pub delivery_instruction: Option<String>,
    pub voice_revision_id: String,
    pub language: String,
}
