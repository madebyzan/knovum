use tokio_util::sync::CancellationToken;

use super::{
    contracts::{DictationFailure, TranscriptionOutcome},
    insertion::InsertionTarget,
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
        progress: crate::local_resources::preparation_progress::ResourcePreparationProgress,
    },
    Finished {
        session_id: String,
        target: InsertionTarget,
        transcription: Result<TranscriptionOutcome, DictationFailure>,
    },
}

pub(super) enum ActiveSession {
    Idle,
    Recording {
        id: String,
        target: InsertionTarget,
        recorder: Box<Recorder>,
        wav: std::path::PathBuf,
        model: crate::local_resources::model_catalog::LocalModelId,
    },
    Transcribing {
        id: String,
        cancellation: CancellationToken,
    },
}
