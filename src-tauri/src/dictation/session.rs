use tokio_util::sync::CancellationToken;

use super::{
    contracts::{DictationFailure, TranscriptionOutcome},
    recorder::Recorder,
};

pub(crate) enum DictationAction {
    Press,
    Release,
    Cancel,
    Dismiss,
    Shutdown,
    DeviceFailed {
        session_id: String,
        failure: DictationFailure,
    },
    PreparationProgress {
        session_id: String,
        progress: knovum_local_resources::preparation_progress::ResourcePreparationProgress,
    },
    Finished {
        session_id: String,
        source_application_name: Option<String>,
        captured_at_ms: u64,
        transcription: Result<TranscriptionOutcome, DictationFailure>,
    },
}

pub(super) enum ActiveSession {
    Idle,
    Recording {
        id: String,
        source_application_name: Option<String>,
        started_at_ms: u64,
        recorder: Box<Recorder>,
        wav: std::path::PathBuf,
        model: knovum_local_resources::model_catalog::LocalModelId,
    },
    Transcribing {
        id: String,
        cancellation: CancellationToken,
    },
}
