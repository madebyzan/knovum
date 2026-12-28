pub(crate) mod builtin_agent;
pub(crate) mod context;
pub(crate) mod contracts;
mod execution;
pub(in crate::spaces) mod extensions;
pub(crate) mod links;
pub(crate) mod outputs;
pub(crate) mod queries;
pub(crate) mod repository;
mod shell;
pub(crate) mod tool_operations;
mod tools;
pub(crate) mod upload;

pub(crate) fn recover_tasks(app: tauri::AppHandle) {
    builtin_agent::recover(app);
}

pub(crate) async fn resume_task(app: tauri::AppHandle, run_id: &str) -> Result<(), String> {
    builtin_agent::resume(app, run_id).await
}

pub(crate) use contracts::ConversationTaskFinishedState;
pub use contracts::{
    Conversation, ConversationTaskAccepted, ConversationTaskUpdate, StartBuiltinAgentTaskRequest,
    SubmitConversationTaskRequest,
};
pub(crate) use contracts::{ConversationDraft, SaveConversationDraftRequest};
pub(crate) use repository::ensure_branch_idle;
pub(crate) use repository::ConversationMessage;
pub(crate) use repository::{
    ConversationMessageAttachment, ConversationMessageContent, ConversationMessageOutput,
};
#[cfg(test)]
pub(crate) use tools::project as project_builtin_tools;

pub(crate) fn cancel_task(run_id: &str) -> Result<(), String> {
    builtin_agent::cancel(run_id)
}

pub(crate) async fn wait_task_idle(run_id: &str) -> Result<(), String> {
    builtin_agent::wait_idle(run_id).await
}
pub(crate) mod prompt_policy;
