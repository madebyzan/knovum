use serde::{Deserialize, Serialize};

pub const MOSS_NANO_MODEL_SPEC_ID: &str = "moss-tts-nano-100m-onnx-bundled-v2";

/// Whether a line spoken by this voice can carry a delivery instruction: the engine must take a
/// style, and VoxCPM2 takes one only when it clones from the recording alone — with the exact
/// transcript it continues the reference as spoken.
pub fn supports_delivery_instruction(engine: &str, source: &str, transcript: Option<&str>) -> bool {
    use knovum_inference_contracts::speech_wire::SpeechSynthesisEngine as Engine;
    Engine::from_id(engine).is_some_and(|engine| {
        source == "reference"
            && engine.accepts_style()
            && (engine != Engine::VoxCpm2 || transcript.is_none())
    })
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DeliveryInstructionSupport {
    Supported,
    Unsupported,
}

impl DeliveryInstructionSupport {
    pub fn from_voice(engine: &str, source: &str, transcript: Option<&str>) -> Self {
        if supports_delivery_instruction(engine, source, transcript) {
            Self::Supported
        } else {
            Self::Unsupported
        }
    }

    pub fn from_supported(supported: bool) -> Self {
        if supported {
            Self::Supported
        } else {
            Self::Unsupported
        }
    }
}

pub fn validate_delivery_instruction(
    instruction: Option<&str>,
    support: DeliveryInstructionSupport,
) -> Result<Option<&str>, String> {
    let Some(instruction) = instruction else {
        return Ok(None);
    };
    let instruction = instruction.trim();
    if !(1..=500).contains(&instruction.chars().count()) {
        return Err("Delivery instruction must contain between 1 and 500 characters".into());
    }
    if matches!(support, DeliveryInstructionSupport::Unsupported) {
        return Err("This voice revision does not support delivery instructions".into());
    }
    Ok(Some(instruction))
}

fn empty_object() -> serde_json::Value {
    serde_json::json!({})
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct VoiceSynthesisConfig {
    pub speed: f32,
    pub sample_rate: u32,
    pub seed: u32,
}

pub fn parse_synthesis_config(value: &serde_json::Value) -> Result<VoiceSynthesisConfig, String> {
    let config = VoiceSynthesisConfig::deserialize(value).map_err(|error| error.to_string())?;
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

#[derive(Debug, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct VoiceLibraryRevision {
    pub profile_id: String,
    pub name: String,
    pub source_kind: String,
    pub revision_id: String,
    pub revision: i64,
    pub is_active: bool,
    /// Derived from the engine, source and transcript by [`supports_delivery_instruction`] once
    /// the row is read (see [`VoiceLibraryRevision::read`]); never computed in SQL.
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
    pub fn read(mut self) -> Self {
        self.supports_delivery_instruction = supports_delivery_instruction(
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

#[derive(Debug)]
pub struct VoiceExecution {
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
        Option<knovum_local_resources::preparation_progress::ResourcePreparationProgress>,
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
