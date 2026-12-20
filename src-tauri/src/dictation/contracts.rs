use serde::Serialize;

#[derive(Debug)]
pub(crate) enum DictationFailure {
    Cancelled,
    Classified { code: &'static str, message: String },
}

impl DictationFailure {
    pub(crate) fn classified(code: &'static str, message: impl Into<String>) -> Self {
        Self::Classified {
            code,
            message: message.into(),
        }
    }

    pub(crate) fn into_parts(self) -> (&'static str, String) {
        match self {
            Self::Cancelled => ("cancelled", "Dictation was cancelled".into()),
            Self::Classified { code, message } => (code, message),
        }
    }
}

impl From<String> for DictationFailure {
    fn from(message: String) -> Self {
        Self::classified("dictation_failed", message)
    }
}

#[derive(Clone, Copy, Serialize, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "dictation/")]
pub(crate) enum DictationPhase {
    Idle,
    Recording,
    PreparingResources,
    Transcribing,
    Result,
    Failed,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "dictation/")]
pub(crate) enum DictationDeliveryMode {
    #[default]
    InsertAtCursor,
    CaptureToInbox,
}

#[derive(Clone, Copy, Serialize, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "dictation/")]
pub(crate) enum InsertionOutcome {
    Inserted,
    SavedToInbox,
    NotAttempted,
    FocusChanged,
    PermissionDenied,
    Failed,
}

#[derive(Clone, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "dictation/")]
pub(crate) struct DictationSnapshot {
    pub(crate) phase: DictationPhase,
    pub(crate) delivery_mode: DictationDeliveryMode,
    pub(crate) resources:
        Option<knovum_local_resources::preparation_progress::ResourcePreparationProgress>,
    pub(crate) session_id: Option<String>,
    pub(crate) started_at: Option<u64>,
    pub(crate) target_application_name: Option<String>,
    pub(crate) text: Option<String>,
    pub(crate) language: Option<String>,
    pub(crate) insertion: Option<InsertionOutcome>,
    pub(crate) captured_node_id: Option<String>,
    pub(crate) error_code: Option<String>,
    pub(crate) error_message: Option<String>,
}

impl Default for DictationSnapshot {
    fn default() -> Self {
        Self {
            phase: DictationPhase::Idle,
            delivery_mode: DictationDeliveryMode::InsertAtCursor,
            resources: None,
            session_id: None,
            started_at: None,
            target_application_name: None,
            text: None,
            language: None,
            insertion: None,
            captured_node_id: None,
            error_code: None,
            error_message: None,
        }
    }
}

impl DictationSnapshot {
    pub(crate) fn failed(session_id: Option<String>, code: &str, message: String) -> Self {
        Self {
            phase: DictationPhase::Failed,
            session_id,
            error_code: Some(code.into()),
            error_message: Some(message),
            ..Self::default()
        }
    }
}

#[cfg(knovum_supported_desktop)]
pub(crate) struct InboxCapturePayload {
    pub(crate) text: String,
    pub(crate) source_application_name: Option<String>,
    pub(crate) captured_at_ms: u64,
}

pub(crate) struct RecordedAudio {
    pub(crate) sample_rate: u32,
    pub(crate) channels: u16,
}

pub(crate) struct TranscriptionOutcome {
    pub(crate) text: String,
    pub(crate) language: String,
}
