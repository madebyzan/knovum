mod extra;

use super::model_catalog::{
    descriptors::{
        LocalModelCapability, LocalModelMemory, LocalModelMetadata, LocalModelOperation,
        LocalModelReferenceDuration, LocalModelReferenceTranscript,
    },
    LocalModelId,
};

pub(crate) struct LocalModelManifest {
    pub id: LocalModelId,
    pub name: &'static str,
    pub capability: LocalModelCapability,
    pub operations: &'static [LocalModelOperation],
    pub reference_transcript: LocalModelReferenceTranscript,
    pub memory: LocalModelMemory,
}

pub(super) const NONE: &[LocalModelOperation] = &[];
pub(super) const CLONING: &[LocalModelOperation] = &[LocalModelOperation::VoiceCloning];
pub(super) const VOX: &[LocalModelOperation] = &[
    LocalModelOperation::VoiceCloning,
    LocalModelOperation::VoiceDesign,
];

pub(super) const fn entry(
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

pub(crate) const MANIFESTS_CORE: &[LocalModelManifest] = {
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
    ]
};

pub(crate) fn metadata_for(model: LocalModelId) -> LocalModelMetadata {
    let manifest = MANIFESTS_CORE
        .iter()
        .chain(extra::MANIFESTS_EXTRA)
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

impl LocalModelId {
    pub(crate) fn capability(self) -> LocalModelCapability {
        metadata_for(self).capability
    }

    pub(crate) fn name(self) -> &'static str {
        metadata_for(self).name
    }
}
