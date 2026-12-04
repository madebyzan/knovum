use super::{
    model_catalog::LocalModelId,
    model_metadata::{
        LocalModelCapability, LocalModelMemory, LocalModelMetadata, LocalModelOperation,
        LocalModelReferenceDuration, LocalModelReferenceTranscript,
    },
};

pub(crate) struct LocalModelManifest {
    pub id: LocalModelId,
    pub name: &'static str,
    pub capability: LocalModelCapability,
    pub operations: &'static [LocalModelOperation],
    pub reference_transcript: LocalModelReferenceTranscript,
    pub memory: LocalModelMemory,
}

const NONE: &[LocalModelOperation] = &[];
const CLONING: &[LocalModelOperation] = &[LocalModelOperation::VoiceCloning];
const VOX: &[LocalModelOperation] = &[
    LocalModelOperation::VoiceCloning,
    LocalModelOperation::VoiceDesign,
];

const fn entry(
    id: LocalModelId,
    name: &'static str,
    capability: LocalModelCapability,
    operations: &'static [LocalModelOperation],
    reference_transcript: LocalModelReferenceTranscript,
    memory: LocalModelMemory,
) -> LocalModelManifest {
    LocalModelManifest {
        id,
        name,
        capability,
        operations,
        reference_transcript,
        memory,
    }
}

pub(crate) const MANIFESTS: &[LocalModelManifest] = {
    use LocalModelCapability as C;
    use LocalModelId as M;
    use LocalModelMemory::{Any, QualifiedOnGib};
    use LocalModelReferenceTranscript::{OptionalConfirmed, Unused};
    &[
        entry(
            M::Qwen3Embedding,
            "Qwen3 Embedding · 0.6B",
            C::Embedding,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::WhisperSmall,
            "Whisper Small",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::WhisperTiny,
            "Whisper Tiny",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::WhisperBase,
            "Whisper Base",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::WhisperMedium,
            "Whisper Medium · Q8",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::WhisperMediumFull,
            "Whisper Medium · F16",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::WhisperLargeV3TurboQ8,
            "Whisper Large-v3 Turbo · Q8",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::WhisperLargeV3Turbo,
            "Whisper Large-v3 Turbo · F16",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::WhisperLargeV3,
            "Whisper Large-v3",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::Qwen3Asr,
            "Qwen3-ASR · 1.7B / Q8",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::Qwen3AsrF16,
            "Qwen3-ASR · 1.7B / F16",
            C::Transcription,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::MossNano,
            "MOSS-TTS-Nano · 100M",
            C::SpeechSynthesis,
            CLONING,
            Unused,
            Any,
        ),
        entry(
            M::VoxCpm2,
            "VoxCPM2 · Full",
            C::SpeechSynthesis,
            VOX,
            OptionalConfirmed,
            QualifiedOnGib(32),
        ),
        entry(
            M::VoxCpm2Bf16,
            "VoxCPM2 · BF16",
            C::SpeechSynthesis,
            VOX,
            OptionalConfirmed,
            QualifiedOnGib(32),
        ),
        entry(
            M::VoxCpm2Q8,
            "VoxCPM2 · Q8",
            C::SpeechSynthesis,
            VOX,
            OptionalConfirmed,
            QualifiedOnGib(32),
        ),
        entry(
            M::IndexTts2,
            "IndexTTS2 · Q8",
            C::SpeechSynthesis,
            CLONING,
            Unused,
            QualifiedOnGib(16),
        ),
        entry(
            M::IndexTts2F16,
            "IndexTTS2 · F16",
            C::SpeechSynthesis,
            CLONING,
            Unused,
            QualifiedOnGib(24),
        ),
        entry(
            M::Qwen3Tts,
            "Qwen3-TTS · 1.7B / Q8",
            C::SpeechSynthesis,
            CLONING,
            OptionalConfirmed,
            QualifiedOnGib(16),
        ),
        entry(
            M::Qwen3TtsBf16,
            "Qwen3-TTS · 1.7B / BF16",
            C::SpeechSynthesis,
            CLONING,
            OptionalConfirmed,
            QualifiedOnGib(16),
        ),
        entry(
            M::Qwen3TtsSmall,
            "Qwen3-TTS · 0.6B / Q8",
            C::SpeechSynthesis,
            CLONING,
            OptionalConfirmed,
            QualifiedOnGib(8),
        ),
        entry(
            M::CosyVoice3,
            "Fun-CosyVoice3 · 0.5B / Q8",
            C::SpeechSynthesis,
            CLONING,
            OptionalConfirmed,
            QualifiedOnGib(16),
        ),
        entry(
            M::Qwen3Aligner,
            "Qwen3 Forced Aligner · 0.6B / F16",
            C::SpeechAlignment,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::Qwen3AlignerQ8,
            "Qwen3 Forced Aligner · 0.6B / Q8",
            C::SpeechAlignment,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::SherpaDiarization,
            "Sherpa-ONNX · Segmentation 3.0 / INT8 + ERes2Net",
            C::SpeechDiarization,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::SherpaDiarizationCampplus,
            "Sherpa-ONNX · Segmentation 3.0 / INT8 + CAM++",
            C::SpeechDiarization,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::SherpaDiarizationFull,
            "Sherpa-ONNX · Segmentation 3.0 / FP32 + ERes2Net",
            C::SpeechDiarization,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::SherpaDiarizationEres2netLarge,
            "Sherpa-ONNX · Segmentation 3.0 / FP32 + ERes2Net Large",
            C::SpeechDiarization,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::HtDemucs,
            "HTDemucs · Q8",
            C::SpeechSeparation,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::HtDemucsF16,
            "HTDemucs · F16",
            C::SpeechSeparation,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::BirefnetLite,
            "BiRefNet · Lite",
            C::ImageSegmentation,
            NONE,
            Unused,
            QualifiedOnGib(16),
        ),
        entry(
            M::BirefnetGeneral,
            "BiRefNet · General",
            C::ImageSegmentation,
            NONE,
            Unused,
            QualifiedOnGib(24),
        ),
        entry(
            M::BirefnetPortrait,
            "BiRefNet · Portrait",
            C::ImageSegmentation,
            NONE,
            Unused,
            QualifiedOnGib(24),
        ),
        entry(
            M::Ben2Base,
            "BEN2 · Base",
            C::ImageSegmentation,
            NONE,
            Unused,
            QualifiedOnGib(16),
        ),
        entry(
            M::IsnetAnime,
            "IS-Net · Anime",
            C::ImageSegmentation,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::RealEsrganGeneralX4v3,
            "Real-ESRGAN · General x4v3",
            C::ImageUpscaling,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::RealEsrganX4plus,
            "Real-ESRGAN · x4plus",
            C::ImageUpscaling,
            NONE,
            Unused,
            Any,
        ),
        entry(M::Lama, "Big LaMa", C::ImageInpainting, NONE, Unused, Any),
        entry(
            M::MobileSam,
            "MobileSAM",
            C::ImageSelection,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::Sam2HieraTiny,
            "SAM 2.1 · Hiera-Tiny",
            C::ImageSelection,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::DepthAnythingV2SmallUint8,
            "Depth Anything V2 · Small / UINT8",
            C::ImageDepth,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::DepthAnythingV2Small,
            "Depth Anything V2 · Small / FP32",
            C::ImageDepth,
            NONE,
            Unused,
            Any,
        ),
        entry(
            M::PpOcrV6Small,
            "PP-OCRv6 · Small",
            C::TextRecognition,
            NONE,
            Unused,
            Any,
        ),
    ]
};

pub(crate) fn metadata_for(model: LocalModelId) -> LocalModelMetadata {
    let manifest = MANIFESTS
        .iter()
        .find(|entry| entry.id == model)
        .expect("Every LocalModelId must have a LocalModelManifest entry");
    let reference_duration = match model {
        LocalModelId::MossNano => Some(LocalModelReferenceDuration {
            min_ms: knovum_inference_contracts::speech_wire::VOICE_REFERENCE_MIN_DURATION_MS,
            max_ms: knovum_inference_contracts::speech_wire::MOSS_NANO_MAX_REFERENCE_DURATION_MS,
        }),
        _ => model
            .voice_engine()
            .map(|engine| LocalModelReferenceDuration {
                min_ms: knovum_inference_contracts::speech_wire::VOICE_REFERENCE_MIN_DURATION_MS,
                max_ms: engine.max_reference_duration_ms(),
            }),
    };
    LocalModelMetadata {
        name: manifest.name,
        capability: manifest.capability,
        operations: manifest.operations,
        reference_transcript: manifest.reference_transcript,
        reference_duration,
        memory: manifest.memory,
    }
}
