use serde::{Deserialize, Serialize};

use super::model_catalog::LocalModelId;

#[derive(
    Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, schemars::JsonSchema, ts_rs::TS,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub enum LocalModelCapability {
    Embedding,
    Transcription,
    SpeechSynthesis,
    SpeechAlignment,
    SpeechDiarization,
    SpeechSeparation,
    ImageSegmentation,
    ImageUpscaling,
    ImageInpainting,
    ImageSelection,
    ImageDepth,
    TextRecognition,
}

#[derive(Clone, Copy, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub enum LocalModelOperation {
    VoiceCloning,
    VoiceDesign,
}

#[derive(Clone, Copy, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub enum LocalModelReferenceTranscript {
    Unused,
    OptionalConfirmed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct LocalModelReferenceDuration {
    pub min_ms: u64,
    pub max_ms: u64,
}

#[derive(Clone, Copy)]
pub enum LocalModelMemory {
    Any,
    QualifiedOnGib(u64),
}

impl LocalModelMemory {
    pub(super) fn advisory_bytes(self, usable_bytes: Option<u64>) -> Option<u64> {
        let (Self::QualifiedOnGib(gib), Some(usable_bytes)) = (self, usable_bytes) else {
            return None;
        };
        let qualified = gib * 1024 * 1024 * 1024;
        (usable_bytes < qualified).then_some(qualified)
    }
}

pub(crate) struct LocalModelMetadata {
    pub name: &'static str,
    pub capability: LocalModelCapability,
    pub operations: &'static [LocalModelOperation],
    pub reference_transcript: LocalModelReferenceTranscript,
    pub reference_duration: Option<LocalModelReferenceDuration>,
    pub memory: LocalModelMemory,
}

pub(crate) fn metadata(model: LocalModelId) -> LocalModelMetadata {
    super::manifest::metadata_for(model)
}
