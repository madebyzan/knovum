use super::external_agent;
use crate::foundation::app_error::AppError;
use crate::spaces::conversations::{
    builtin_agent, ConversationTaskAccepted, ConversationTaskUpdate, SubmitConversationTaskRequest,
};
use knovum_ai::contracts::TaskTargetSelection;

#[tauri::command]
pub async fn start_conversation_task(
    app: tauri::AppHandle,
    request: SubmitConversationTaskRequest,
    updates: tauri::ipc::Channel<ConversationTaskUpdate>,
) -> Result<ConversationTaskAccepted, AppError> {
    match request.target.clone() {
        TaskTargetSelection::Model {
            connection_id,
            model_id,
            temperature,
        } => {
            builtin_agent::start(
                app,
                request.into_model(knovum_ai::contracts::ModelTargetSelection::Model {
                    connection_id,
                    model_id,
                    temperature,
                }),
                updates,
            )
            .await
        }
        TaskTargetSelection::Agent { runtime_kind } => {
            Ok(external_agent::start(app, request, runtime_kind, updates).await?)
        }
    }
}

#[tauri::command]
pub async fn retry_builtin_agent_model(
    app: tauri::AppHandle,
    run_id: String,
    expected_version: i64,
) -> Result<(), AppError> {
    Ok(builtin_agent::retry_model(app, &run_id, expected_version).await?)
}

#[tauri::command]
pub fn prepare_builtin_agent_runtime(app: tauri::AppHandle) {
    crate::agent_runtime::process::pool::prepare(app);
}
