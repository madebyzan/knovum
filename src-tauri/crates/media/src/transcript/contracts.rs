use serde::Serialize;

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct MediaTranscript {
    pub id: String,
    pub source_revision: String,
    pub revision: u32,
    pub language: String,
    pub duration_ms: u64,
    pub text: String,
    pub segments: Vec<NormalizedTranscriptSegment>,
    pub subtitle_cues: Vec<SubtitleCue>,
    pub provenance: TranscriptProvenance,
    pub speaker_tracks: Vec<SpeakerTrack>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub alignment: Option<TranscriptAlignmentProvenance>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub diarization: Option<TranscriptDiarizationProvenance>,
}

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SubtitleCue {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct NormalizedTranscriptSegment {
    pub id: String,
    pub revision: u32,
    pub start_ms: u64,
    pub end_ms: u64,
    pub start_sample: u64,
    pub end_sample: u64,
    pub text: String,
    pub speaker_id: Option<String>,
    pub units: Vec<TranscriptUnit>,
}

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct TranscriptUnit {
    pub id: String,
    pub text: String,
    pub start_character: u32,
    pub end_character: u32,
    pub start_ms: Option<u64>,
    pub end_ms: Option<u64>,
    pub score: Option<f32>,
    pub unaligned_reason: Option<String>,
    pub unit_kind: String,
}

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct TranscriptProvenance {
    pub engine_id: String,
    pub model_spec_id: String,
    pub model_revision: String,
    pub timing: String,
}

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct TranscriptAlignmentProvenance {
    pub engine_id: String,
    pub model_spec_id: String,
    pub model_revision: String,
    pub aligned_at: u64,
}

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct TranscriptDiarizationProvenance {
    pub engine_id: String,
    pub model_spec_id: String,
    pub model_revision: String,
    pub diarized_at: u64,
}

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct SpeakerTrack {
    pub speaker_id: String,
    pub turns: Vec<SpeakerTurn>,
}

#[derive(serde::Deserialize, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub struct SpeakerTurn {
    pub start_ms: u64,
    pub end_ms: u64,
}

#[derive(Clone, Serialize, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TranscriptSegment {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}
