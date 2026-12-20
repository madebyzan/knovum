pub use knovum_media::media::voice_contracts::{
    DraftVoiceCandidateRequest, VoiceCandidate, VoiceCandidateSource, VoiceCandidateStatus,
    VoiceModel,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct VoiceCandidateStepConfiguration {
    pub request: DraftVoiceCandidateRequest,
    pub reference_source: Option<ReferenceSourceSnapshot>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct ReferenceSourceSnapshot {
    pub asset_path: String,
    pub byte_length: u64,
    pub source_revision: String,
    pub duration_ms: u64,
}
