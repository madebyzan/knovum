use serde::{Deserialize, Serialize};

#[derive(
    Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "core/")]
pub enum AppErrorCode {
    ActionInputInvalid,
    AgentTurnBudgetExhausted,
    AgentUnavailable,
    AiTargetUnconfigured,
    AttemptInvalid,
    AttemptStale,
    AuthenticationFailed,
    BudgetExhausted,
    Cancelled,
    CapabilityNotSupported,
    ConversationLinkUnavailable,
    ConversationUploadInvalid,
    ConversationUploadSize,
    ConversationUploadUnauthorized,
    ConversationUploadUnsupported,
    DocumentRenderFailed,
    DocumentWorkerFailed,
    EmptyResponse,
    EnrichmentAlreadyRunning,
    EnrichmentCancelled,
    EnrichmentSourceObsolete,
    Forbidden,
    Internal,
    InvalidArgument,
    InvalidRequest,
    InvalidResponse,
    JsonCanvasImportCancelled,
    JsonError,
    KnowledgeIndexingBusy,
    LocalResourcePreparationCancelled,
    MediaAcquisitionCancelled,
    MediaInsightsCancelled,
    NodeContentStale,
    NotConfigured,
    ObjectStorageRequestFailed,
    OperationFailed,
    PluginOperationCommitting,
    ProviderRequestFailed,
    RateLimited,
    RequestTimeout,
    ResourceInUse,
    RunControlActiveAttemptInterruptFailed,
    RunControlAiInterruptFailed,
    RunControlBuiltinAgentInterruptFailed,
    RunControlExternalAgentInterruptFailed,
    RunStepInvalid,
    SpaceAssetProcessingCancelled,
    SpaceEditRevisionConflict,
    SpaceEditorResourceProtected,
    StepStale,
    TransientFailure,
    UnsupportedDevice,
    UnsupportedProvider,
    VideoEditRenderCancelled,
}

impl AppErrorCode {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ActionInputInvalid => "action_input_invalid",
            Self::AgentTurnBudgetExhausted => "agent_turn_budget_exhausted",
            Self::AgentUnavailable => "agent_unavailable",
            Self::AiTargetUnconfigured => "ai_target_unconfigured",
            Self::AttemptInvalid => "attempt_invalid",
            Self::AttemptStale => "attempt_stale",
            Self::AuthenticationFailed => "authentication_failed",
            Self::BudgetExhausted => "budget_exhausted",
            Self::Cancelled => "cancelled",
            Self::CapabilityNotSupported => "capability_not_supported",
            Self::ConversationLinkUnavailable => "conversation_link_unavailable",
            Self::ConversationUploadInvalid => "conversation_upload_invalid",
            Self::ConversationUploadSize => "conversation_upload_size",
            Self::ConversationUploadUnauthorized => "conversation_upload_unauthorized",
            Self::ConversationUploadUnsupported => "conversation_upload_unsupported",
            Self::DocumentRenderFailed => "document_render_failed",
            Self::DocumentWorkerFailed => "document_worker_failed",
            Self::EmptyResponse => "empty_response",
            Self::EnrichmentAlreadyRunning => "enrichment_already_running",
            Self::EnrichmentCancelled => "enrichment_cancelled",
            Self::EnrichmentSourceObsolete => "enrichment_source_obsolete",
            Self::Forbidden => "forbidden",
            Self::Internal => "internal",
            Self::InvalidArgument => "invalid_argument",
            Self::InvalidRequest => "invalid_request",
            Self::InvalidResponse => "invalid_response",
            Self::JsonCanvasImportCancelled => "json_canvas_import_cancelled",
            Self::JsonError => "json_error",
            Self::KnowledgeIndexingBusy => "knowledge_indexing_busy",
            Self::LocalResourcePreparationCancelled => "local_resource_preparation_cancelled",
            Self::MediaAcquisitionCancelled => "media_acquisition_cancelled",
            Self::MediaInsightsCancelled => "media_insights_cancelled",
            Self::NodeContentStale => "node_content_stale",
            Self::NotConfigured => "not_configured",
            Self::ObjectStorageRequestFailed => "object_storage_request_failed",
            Self::OperationFailed => "operation_failed",
            Self::PluginOperationCommitting => "plugin_operation_committing",
            Self::ProviderRequestFailed => "provider_request_failed",
            Self::RateLimited => "rate_limited",
            Self::RequestTimeout => "request_timeout",
            Self::ResourceInUse => "resource_in_use",
            Self::RunControlActiveAttemptInterruptFailed => {
                "run_control_active_attempt_interrupt_failed"
            }
            Self::RunControlAiInterruptFailed => "run_control_ai_interrupt_failed",
            Self::RunControlBuiltinAgentInterruptFailed => {
                "run_control_builtin_agent_interrupt_failed"
            }
            Self::RunControlExternalAgentInterruptFailed => {
                "run_control_external_agent_interrupt_failed"
            }
            Self::RunStepInvalid => "run_step_invalid",
            Self::SpaceAssetProcessingCancelled => "space_asset_processing_cancelled",
            Self::SpaceEditRevisionConflict => "space_edit_revision_conflict",
            Self::SpaceEditorResourceProtected => "space_editor_resource_protected",
            Self::StepStale => "step_stale",
            Self::TransientFailure => "transient_failure",
            Self::UnsupportedDevice => "unsupported_device",
            Self::UnsupportedProvider => "unsupported_provider",
            Self::VideoEditRenderCancelled => "video_edit_render_cancelled",
        }
    }
}

impl std::fmt::Display for AppErrorCode {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(self.as_str())
    }
}
