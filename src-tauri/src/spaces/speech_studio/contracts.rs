use serde::{Deserialize, Serialize};

pub(super) const WORKFLOW: &str = "speech_project_generation_v1";

pub(crate) use crate::media::speech_voice::{
    parse_synthesis_config, VoiceExecution, VoiceSynthesisConfig,
};
pub use crate::media::speech_voice::{SpeechAudioOutput, VoiceLibraryRevision};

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
