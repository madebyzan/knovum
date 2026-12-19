use serde::{Deserialize, Serialize};

use super::super::{
    model_catalog::LocalModelId,
    models::catalog::{self, ModelKind},
    preparation_progress::{ResourcePreparationProgress, ResourcePreparationState},
};
use crate::foundation::app_error::AppError;

#[derive(Clone, Deserialize, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ResourcePreparationTarget {
    Transcription,
    TextEmbedding,
    ImageSegmentation,
    SpeechSynthesis,
    VoiceDesign,
    Model { model: LocalModelId },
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

impl LocalModelId {
    pub(crate) fn preparation(self) -> ResourcePreparationTarget {
        match self {
            Self::Qwen3Embedding => ResourcePreparationTarget::TextEmbedding,
            Self::WhisperSmall => ResourcePreparationTarget::Transcription,
            Self::WhisperTiny
            | Self::WhisperBase
            | Self::WhisperMedium
            | Self::WhisperMediumFull
            | Self::WhisperLargeV3TurboQ8
            | Self::WhisperLargeV3Turbo
            | Self::WhisperLargeV3
            | Self::Qwen3Asr
            | Self::Qwen3AsrF16
            | Self::RealEsrganGeneralX4v3
            | Self::RealEsrganX4plus
            | Self::Lama
            | Self::MobileSam
            | Self::Sam2HieraTiny
            | Self::DepthAnythingV2SmallUint8
            | Self::DepthAnythingV2Small
            | Self::PpOcrV6Small
            | Self::BirefnetGeneral
            | Self::BirefnetPortrait
            | Self::Ben2Base
            | Self::IsnetAnime
            | Self::VoxCpm2Bf16
            | Self::VoxCpm2Q8
            | Self::IndexTts2
            | Self::IndexTts2F16
            | Self::Qwen3Tts
            | Self::Qwen3TtsBf16
            | Self::Qwen3TtsSmall
            | Self::CosyVoice3
            | Self::Qwen3AlignerQ8
            | Self::HtDemucsF16
            | Self::SherpaDiarizationCampplus
            | Self::SherpaDiarizationFull
            | Self::SherpaDiarizationEres2netLarge => {
                ResourcePreparationTarget::Model { model: self }
            }
            Self::MossNano => ResourcePreparationTarget::SpeechSynthesis,
            Self::VoxCpm2 => ResourcePreparationTarget::VoiceDesign,
            Self::Qwen3Aligner => ResourcePreparationTarget::SpeechAlignment,
            Self::BirefnetLite => ResourcePreparationTarget::ImageSegmentation,
            Self::HtDemucs => ResourcePreparationTarget::SpeechSeparation,
            Self::SherpaDiarization => ResourcePreparationTarget::SpeechDiarization,
        }
    }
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
