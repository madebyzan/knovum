use crate::{artifact, images::Images, verified_runtime::VerifiedRuntime};
use knovum_inference_contracts::runtime::{
    RuntimeCapability, RuntimeInitializeParams, RuntimeLimits, RuntimeSession, PROTOCOL_VERSION,
};
use std::path::{Path, PathBuf};

pub(crate) struct Session {
    pub(crate) identity: RuntimeSession,
    pub(crate) work: PathBuf,
    pub(crate) engine: Engine,
}

pub(crate) enum Engine {
    Images(Images),
    Embedding(Box<crate::embedding::Embedding>),
    Transcription(Box<crate::speech::transcription::Transcriber>),
    Separation(crate::speech::separation::Separator),
    Alignment(crate::speech::alignment::Aligner),
    Synthesis(crate::speech::synthesis::Synthesizer),
    Diarization(crate::speech::diarization::Diarizer),
}

impl Session {
    pub(crate) fn initialize(params: RuntimeInitializeParams) -> Result<Self, String> {
        if params.protocol_version != PROTOCOL_VERSION
            || !artifact::valid_name(&params.session_id, 128, false)
            || params.capability_spec_id.is_empty()
        {
            return Err("runtime_mismatch: invalid worker initialization identity".into());
        }
        let work = PathBuf::from(&params.work_directory);
        if !work.is_absolute() {
            return Err("invalid_input: work directory must be absolute".into());
        }
        artifact::require_directory(&work)?;
        let runtime = VerifiedRuntime::initialize(
            Path::new(&params.runtime_manifest_path),
            &params.runtime_digest,
        )?;
        let engine = Engine::load(&params, &runtime)?;
        Ok(Self {
            work,
            engine,
            identity: RuntimeSession {
                protocol_version: PROTOCOL_VERSION,
                runtime_digest: params.runtime_digest,
                session_id: params.session_id,
                capability: params.capability,
                capability_spec_id: params.capability_spec_id,
                device_profile: params.device_profile,
                capabilities: vec![params.capability.method().into()],
                limits: RuntimeLimits::CURRENT,
            },
        })
    }
}

impl Engine {
    /// A worker freezes one capability and one model at initialization and serves nothing else for
    /// the rest of its life, so its engine is built here rather than on first use: these bytes
    /// belong to the initialization budget, and no request pays for a load it did not ask for.
    fn load(params: &RuntimeInitializeParams, runtime: &VerifiedRuntime) -> Result<Self, String> {
        use crate::speech::{
            alignment::Aligner, diarization::Diarizer, separation::Separator,
            synthesis::Synthesizer, transcription::Transcriber,
        };
        match params.capability {
            RuntimeCapability::Embedding => Ok(Self::Embedding(Box::new(
                crate::embedding::Embedding::new(params)?,
            ))),
            RuntimeCapability::SpeechTranscription => Ok(Self::Transcription(Box::new(
                Transcriber::new(params, runtime)?,
            ))),
            RuntimeCapability::SpeechSeparation => {
                Ok(Self::Separation(Separator::new(params, runtime)?))
            }
            RuntimeCapability::SpeechDiarization => {
                Ok(Self::Diarization(Diarizer::new(params, runtime)?))
            }
            RuntimeCapability::SpeechAlignment => {
                Ok(Self::Alignment(Aligner::new(params, runtime)?))
            }
            RuntimeCapability::SpeechSynthesis => {
                Ok(Self::Synthesis(Synthesizer::new(params, runtime)?))
            }
            RuntimeCapability::ImageSegmentation
            | RuntimeCapability::ImageUpscaling
            | RuntimeCapability::ImageInpainting
            | RuntimeCapability::ImageSelection
            | RuntimeCapability::ImageDepth
            | RuntimeCapability::ImageTextRecognition => Ok(Self::Images(Images::new(params)?)),
        }
    }
}
