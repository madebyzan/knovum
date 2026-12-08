use serde::{Deserialize, Serialize};

fn empty_object() -> serde_json::Value {
    serde_json::json!({})
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct VoiceSynthesisConfig {
    pub speed: f32,
    pub sample_rate: u32,
    pub seed: u32,
}

pub(crate) fn parse_synthesis_config(
    value: &serde_json::Value,
) -> Result<VoiceSynthesisConfig, String> {
    let config = VoiceSynthesisConfig::deserialize(value).map_err(crate::spaces::db::json_error)?;
    if !config.speed.is_finite() || !(0.5..=2.0).contains(&config.speed) || config.sample_rate == 0
    {
        return Err("Voice synthesis configuration is invalid".to_owned());
    }
    Ok(config)
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct CreatePresetVoiceRequest {
    pub name: String,
    pub preset_voice_id: String,
    pub engine_id: String,
    pub model_spec_id: String,
    pub language: String,
    #[serde(default = "empty_object")]
    pub synthesis_config: serde_json::Value,
}

#[derive(Debug, Serialize, sqlx::FromRow, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct VoiceLibraryRevision {
    pub profile_id: String,
    pub name: String,
    pub source_kind: String,
    pub revision_id: String,
    pub revision: i64,
    pub is_active: bool,
    /// Derived from the engine, source and transcript by [`delivery_instruction::supports`]
    /// once the row is read (see [`VoiceLibraryRevision::read`]); never computed in SQL.
    ///
    /// [`delivery_instruction::supports`]: super::super::delivery_instruction::supports
    #[sqlx(skip)]
    pub supports_delivery_instruction: bool,
    #[serde(skip)]
    #[ts(skip)]
    pub reference_text: Option<String>,
    pub engine_id: String,
    pub model_spec_id: String,
    pub language: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub preset_voice_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub archived_at: Option<i64>,
    pub updated_at: i64,
}

impl VoiceLibraryRevision {
    /// A row as read from the library, with what follows from its stored configuration settled.
    pub(crate) fn read(mut self) -> Self {
        self.supports_delivery_instruction = super::super::delivery_instruction::supports(
            &self.engine_id,
            &self.source_kind,
            self.reference_text.as_deref(),
        );
        self
    }
}

#[derive(Clone, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpeechPreviewAudioChunk {
    pub request_id: String,
    pub attempt_epoch: u64,
    pub seq: u64,
    pub sample_rate: u32,
    pub sample_count: u64,
    pub pcm16: Vec<u8>,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct PreviewVoiceRequest {
    pub job_id: String,
    pub source: VoicePreviewSource,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub delivery_instruction: Option<String>,
    pub pronunciation_lexicon: serde_json::Value,
}

#[derive(Debug, Deserialize, ts_rs::TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub enum VoicePreviewSource {
    Revision {
        #[serde(rename = "revisionId")]
        revision_id: String,
    },
    Preset {
        #[serde(rename = "speakerId")]
        speaker_id: String,
        language: String,
    },
}

#[derive(Debug, sqlx::FromRow)]
pub(in crate::spaces::speech_studio) struct VoiceExecution {
    pub revision_id: String,
    pub source_kind: String,
    pub engine_id: String,
    pub model_spec_id: String,
    pub language: String,
    pub preset_voice_id: Option<String>,
    pub reference_asset_id: Option<String>,
    pub reference_source_revision: Option<String>,
    pub reference_text: Option<String>,
    pub design_description: Option<String>,
    pub synthesis_config: String,
}
