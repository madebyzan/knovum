use knovum_ai::{
    commands::text,
    contracts::ProviderId,
    models::spec::ModelSpec,
    queries::{catalog, connection_probe, models},
    registry::ProviderDescriptor,
    remote_registry::{self, RemoteRegistrySyncOutcome},
    settings::{self, AiSettings},
    tasks::{
        completion::TaskCompletionOutput,
        stream::TaskStreamEvent,
        text::{
            EditorTransformCommandRequest, NarrationPreparationCommandRequest,
            SocialPostGenerationCommandRequest, TranslationCommandRequest,
        },
    },
    usage::{
        self,
        contracts::{UsageReport, UsageReportRequest},
    },
};
use knovum_external_agents::{
    AgentApprovalDecision, ExternalAgentDescriptor, ExternalAgentInstallation,
};
use knovum_foundation::app_error::{AppError, AppResult};
use tauri::{ipc::Channel, AppHandle};

use super::{channel_sink, runtime};

#[tauri::command]
pub(super) async fn await_runtime(app: AppHandle) -> Result<(), AppError> {
    Ok(runtime(&app).await_runtime().await?)
}

#[tauri::command]
pub(super) fn cancel_job(job_id: String) -> Result<(), AppError> {
    text::cancel_job(job_id)
}

#[tauri::command]
pub(super) async fn detect_external_agent_installations(
) -> Result<Vec<ExternalAgentInstallation>, AppError> {
    catalog::detect_external_agent_installations().await
}

#[tauri::command]
pub(super) async fn detect_local_ollama_models() -> Result<Vec<String>, AppError> {
    catalog::detect_local_ollama_models().await
}

#[tauri::command]
pub(super) fn list_external_agent_descriptors() -> Vec<ExternalAgentDescriptor> {
    catalog::list_external_agent_descriptors()
}

#[tauri::command]
pub(super) fn list_provider_descriptors() -> Vec<ProviderDescriptor> {
    catalog::list_provider_descriptors()
}

#[tauri::command]
pub(super) async fn sync_remote_registry(app: AppHandle) -> RemoteRegistrySyncOutcome {
    remote_registry::sync(&runtime(&app)).await
}

#[tauri::command]
pub(super) fn get_model_spec(provider: ProviderId, model: String) -> ModelSpec {
    catalog::get_model_spec(provider, model)
}

#[tauri::command]
pub(super) async fn fetch_provider_models(
    app: AppHandle,
    connection_id: String,
) -> Result<Vec<models::ProviderModelOption>, AppError> {
    models::fetch_provider_models(runtime(&app), connection_id).await
}

#[tauri::command]
pub(super) async fn probe_provider_connection(
    app: AppHandle,
    connection_id: String,
) -> Result<connection_probe::ProviderConnectionProbe, AppError> {
    connection_probe::probe_provider_connection(runtime(&app), connection_id).await
}

#[tauri::command]
pub(super) fn respond_agent_approval(
    request_id: String,
    decision: AgentApprovalDecision,
) -> Result<(), AppError> {
    super::approvals::respond(&request_id, decision)
}

#[tauri::command]
pub(super) async fn transform_editor_text_stream(
    app: AppHandle,
    request: EditorTransformCommandRequest,
    job_id: String,
    on_event: Channel<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    text::transform_editor_text_stream(runtime(&app), request, job_id, channel_sink(on_event)).await
}

#[tauri::command]
pub(super) async fn translate_text_stream(
    app: AppHandle,
    request: TranslationCommandRequest,
    job_id: String,
    on_event: Channel<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    text::translate_text_stream(runtime(&app), request, job_id, channel_sink(on_event)).await
}

#[tauri::command]
pub(super) async fn prepare_narration_script_stream(
    app: AppHandle,
    request: NarrationPreparationCommandRequest,
    job_id: String,
    on_event: Channel<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    text::prepare_narration_script_stream(runtime(&app), request, job_id, channel_sink(on_event))
        .await
}

#[tauri::command]
pub(super) async fn prepare_social_post_stream(
    app: AppHandle,
    request: SocialPostGenerationCommandRequest,
    job_id: String,
    on_event: Channel<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    text::prepare_social_post_stream(runtime(&app), request, job_id, channel_sink(on_event)).await
}

#[tauri::command]
pub(super) fn validate_model_settings(settings: AiSettings) -> AppResult<()> {
    settings::validate_model_settings(settings)
}

#[tauri::command]
pub(super) async fn get_token_usage_report(
    app: AppHandle,
    request: UsageReportRequest,
) -> Result<UsageReport, AppError> {
    usage::get_token_usage_report(runtime(&app), request).await
}
