mod batch_coordinator;
pub(crate) mod commands;
mod contracts;
mod execution;
mod provenance;
mod repository;
#[cfg(test)]
mod tests;

#[cfg(any(test, feature = "contract-codegen"))]
pub(crate) use contracts::TranslateVideoDubbingRequest;
pub(crate) use contracts::VideoTranslation;
pub(crate) use execution::execute;
pub(crate) use provenance::{validate_saved_provenance, SaveContext};

pub(crate) const NODE_KIND: &str = "speech_video_translation_segment";
pub(crate) const WORKFLOW: &str = "speech_video_translation_v1";
