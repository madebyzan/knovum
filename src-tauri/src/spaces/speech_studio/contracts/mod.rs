mod voice;

use serde::{Deserialize, Serialize};

pub use super::voice_candidates::CreateCandidateVoiceRequest;
#[cfg(any(test, feature = "contract-codegen"))]
pub use super::voice_candidates::{
    DraftVoiceCandidateRequest, VoiceCandidate, VoiceCandidateStatus,
};
pub(super) use voice::VoiceExecution;
pub(crate) use voice::{parse_synthesis_config, VoiceSynthesisConfig};
pub use voice::{
    CreatePresetVoiceRequest, PreviewVoiceRequest, SpeechPreviewAudioChunk, VoiceLibraryRevision,
    VoicePreviewSource,
};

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
pub struct SpeechProjectRevision {
    pub id: String,
    pub project_id: String,
    pub revision: i64,
    pub source_revision: String,
    #[sqlx(json)]
    pub pronunciation_lexicon: std::collections::BTreeMap<String, String>,
    #[sqlx(json)]
    pub output_config: super::project_config::ProjectOutputConfig,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub output_asset_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub output_sha256: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub output_sample_rate: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub output_sample_count: Option<i64>,
    pub created_at: i64,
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

#[derive(Debug, Serialize, sqlx::FromRow, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechProjectSnapshot {
    pub project: SpeechProjectOverview,
    pub revision: SpeechProjectRevision,
    pub segments: Vec<SpeechSegment>,
}

#[derive(Clone, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechGenerationProgress {
    pub stage: String,
    pub completed: u32,
    pub total: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub resources:
        Option<crate::local_resources::preparation::contracts::ResourcePreparationProgress>,
}

#[derive(Clone, Debug, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechAudioOutput {
    pub path: String,
    pub sha256: String,
    pub sample_rate: u32,
    pub sample_count: u64,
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
