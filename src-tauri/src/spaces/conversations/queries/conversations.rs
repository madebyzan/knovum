use super::super::{repository, Conversation};
use crate::foundation::app_error::AppError;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListConversationsRequest {
    space_id: String,
    query: Option<String>,
    archived: Option<bool>,
}

#[tauri::command]
pub async fn list_conversations(
    app: tauri::AppHandle,
    request: ListConversationsRequest,
) -> Result<Vec<Conversation>, AppError> {
    let scope = if request.archived.unwrap_or(false) {
        repository::ConversationArchiveScope::Archived
    } else {
        repository::ConversationArchiveScope::Active
    };
    Ok((repository::list_conversations(
        crate::spaces::db::pool(&app).await?,
        &request.space_id,
        request.query.as_deref(),
        scope,
    )
    .await)?)
}

#[tauri::command]
pub async fn list_conversation_messages(
    app: tauri::AppHandle,
    conversation_id: String,
    branch_id: String,
    before_created_at: Option<i64>,
    before_id: Option<String>,
    limit: Option<u16>,
) -> Result<Vec<repository::ConversationMessage>, AppError> {
    let before = before_created_at.zip(before_id.as_deref());
    Ok((repository::list_messages(
        crate::spaces::db::pool(&app).await?,
        &conversation_id,
        &branch_id,
        before,
        limit.unwrap_or(100),
    )
    .await)?)
}

#[tauri::command]
pub async fn list_conversation_branches(
    app: tauri::AppHandle,
    conversation_id: String,
) -> Result<Vec<String>, AppError> {
    Ok((repository::list_branches(crate::spaces::db::pool(&app).await?, &conversation_id).await)?)
}

#[tauri::command]
pub async fn list_conversation_branch_messages(
    app: tauri::AppHandle,
    conversation_id: String,
    branch_id: String,
) -> Result<Vec<repository::ConversationMessage>, AppError> {
    Ok(repository::all_messages(
        crate::spaces::db::pool(&app).await?,
        &conversation_id,
        &branch_id,
    )
    .await?)
}
