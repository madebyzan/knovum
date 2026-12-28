use crate::foundation::app_error::AppError;
use crate::spaces::conversations::repository;

#[tauri::command]
pub async fn rename_conversation(
    app: tauri::AppHandle,
    conversation_id: String,
    title: String,
) -> Result<(), AppError> {
    Ok((repository::rename(
        crate::spaces::db::pool(&app).await?,
        &conversation_id,
        &title,
    )
    .await)?)
}

#[tauri::command]
pub async fn archive_conversation(
    app: tauri::AppHandle,
    conversation_id: String,
) -> Result<(), AppError> {
    Ok((repository::archive(crate::spaces::db::pool(&app).await?, &conversation_id).await)?)
}

#[tauri::command]
pub async fn unarchive_conversation(
    app: tauri::AppHandle,
    conversation_id: String,
) -> Result<(), AppError> {
    Ok((repository::unarchive(crate::spaces::db::pool(&app).await?, &conversation_id).await)?)
}

async fn cancel_active_runs(
    app: &tauri::AppHandle,
    pool: &sqlx::SqlitePool,
    conversation_id: &str,
) -> Result<(), AppError> {
    let active_run_ids: Vec<String> = sqlx::query_scalar(
        "SELECT t.run_id FROM spaces_builtin_agent_tasks t JOIN spaces_runs r ON r.id=t.run_id
         WHERE t.conversation_id=$1 AND r.completed_at IS NULL",
    )
    .bind(conversation_id)
    .fetch_all(pool)
    .await
    .map_err(crate::spaces::db::sql_error)?;
    if active_run_ids.is_empty() {
        return Ok(());
    }
    for run_id in &active_run_ids {
        crate::spaces::run_control::cancel_run_by_id(app, run_id).await?;
    }
    let mut wait_set = tokio::task::JoinSet::new();
    for run_id in active_run_ids {
        wait_set.spawn(async move { crate::spaces::conversations::wait_task_idle(&run_id).await });
    }
    let wait_all = async {
        while let Some(joined) = wait_set.join_next().await {
            match joined {
                Ok(Ok(())) => {}
                Ok(Err(error)) => return Err(AppError::from(error)),
                Err(error) => return Err(AppError::internal(error.to_string())),
            }
        }
        Ok(())
    };
    match tokio::time::timeout(std::time::Duration::from_secs(5), wait_all).await {
        Ok(result) => result?,
        Err(_) => return Err(AppError::from("conversation-busy")),
    }
    crate::spaces::runs::apply_requested_controls(pool).await?;
    Ok(())
}

#[tauri::command]
pub async fn delete_conversation(
    app: tauri::AppHandle,
    conversation_id: String,
) -> Result<(), AppError> {
    let pool = crate::spaces::db::pool(&app).await?;
    cancel_active_runs(&app, pool, &conversation_id).await?;
    crate::spaces::external_conversations::purge_for_conversation(&app, &conversation_id).await?;
    let space_id: Option<String> =
        sqlx::query_scalar("SELECT space_id FROM spaces_conversations WHERE id=$1")
            .bind(&conversation_id)
            .fetch_optional(pool)
            .await
            .map_err(crate::spaces::db::sql_error)?;
    // The conversation owns every Agent's workspace inside its directory.
    let workspace = space_id
        .map(|space_id| {
            crate::spaces::agent_artifacts::workspace::conversation_directory(
                &app,
                &space_id,
                &conversation_id,
            )
        })
        .transpose()?;
    repository::delete(pool, &conversation_id).await?;
    if let Some(workspace) = workspace {
        crate::external_agents::artifacts::discard(&workspace)?;
    }
    Ok(())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BranchConversationRequest {
    conversation_id: String,
    source_branch_id: String,
    through_message_id: String,
    include_boundary: bool,
}

#[tauri::command]
pub async fn branch_conversation(
    app: tauri::AppHandle,
    request: BranchConversationRequest,
) -> Result<String, AppError> {
    let boundary = if request.include_boundary {
        repository::BranchBoundary::Inclusive
    } else {
        repository::BranchBoundary::Exclusive
    };
    Ok((repository::branch(
        crate::spaces::db::pool(&app).await?,
        &request.conversation_id,
        &request.source_branch_id,
        &request.through_message_id,
        boundary,
    )
    .await)?)
}

#[tauri::command]
pub async fn select_conversation_branch(
    app: tauri::AppHandle,
    conversation_id: String,
    branch_id: String,
) -> Result<(), AppError> {
    Ok((repository::activate_branch(
        crate::spaces::db::pool(&app).await?,
        &conversation_id,
        &branch_id,
    )
    .await)?)
}
