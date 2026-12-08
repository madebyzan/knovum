use serde::{Deserialize, Serialize};

use crate::foundation::app_error::AppError;
use crate::local_resources::models::catalog::{self, ModelKind};

#[derive(Clone, Deserialize, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ResourcePreparationTarget {
    Transcription,
    TextEmbedding,
    ImageSegmentation,
    SpeechSynthesis,
    VoiceDesign,
    Model {
        model: crate::local_resources::model_catalog::LocalModelId,
    },
    SpeechAlignment,
    SpeechSeparation,
    SpeechDiarization,
    MediaImportTools,
}

impl ResourcePreparationTarget {
    pub fn models(&self) -> Option<&'static [ModelKind]> {
        match self {
            Self::Transcription => {
                (!catalog::TRANSCRIPTION_MODELS.is_empty()).then_some(catalog::TRANSCRIPTION_MODELS)
            }
            Self::TextEmbedding => Some(catalog::TEXT_EMBEDDING_MODELS),
            Self::ImageSegmentation => Some(catalog::SegmentationModel::BirefnetLite.models()),
            Self::SpeechSynthesis => Some(catalog::MOSS_NANO_MODELS),
            Self::VoiceDesign => Some(catalog::VOXCPM2_MODELS),
            Self::Model { model } => model.snapshot().map(|snapshot| snapshot.models()),
            Self::SpeechAlignment => (!catalog::SPEECH_ALIGNMENT_MODELS.is_empty())
                .then_some(catalog::SPEECH_ALIGNMENT_MODELS),
            Self::SpeechSeparation => Some(catalog::SPEECH_SEPARATION_MODELS),
            Self::SpeechDiarization => Some(catalog::DiarizationVariant::Int8.models()),
            Self::MediaImportTools => None,
        }
    }
}

#[derive(Clone, Copy, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub enum ResourcePreparationStage {
    Queued,
    Downloading,
    Verifying,
    Installing,
    Ready,
}

#[derive(Clone, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ResourcePreparationProgress {
    pub stage: ResourcePreparationStage,
    pub downloaded: u64,
    pub total: Option<u64>,
    pub percent: Option<u8>,
}

#[derive(Clone, Copy, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub enum ResourcePreparationState {
    Queued,
    Preparing,
    Ready,
    Failed,
    Cancelled,
}

#[derive(Clone, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ResourcePreparationSnapshot {
    pub job_id: String,
    pub title: String,
    pub target: ResourcePreparationTarget,
    pub started_at: u64,
    pub completed_at: Option<u64>,
    pub state: ResourcePreparationState,
    pub progress: ResourcePreparationProgress,
    pub error: Option<AppError>,
}
