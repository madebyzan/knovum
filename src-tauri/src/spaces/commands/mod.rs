use crate::foundation::app_error::AppError;
pub(crate) mod ai_policy;
pub(crate) mod catalog;
pub(crate) mod clipboard_content;
pub(crate) mod conversations;
pub(crate) mod nodes;
mod permanent_deletion;
pub(crate) mod relations;
pub(crate) mod retrieval;
pub(crate) mod scenes;

use tauri::{AppHandle, Runtime};

#[tauri::command]
pub async fn delete_space_permanently<R: Runtime>(
    app: AppHandle<R>,
    request: permanent_deletion::contracts::DeleteSpaceRequest,
) -> Result<Vec<String>, AppError> {
    Ok((permanent_deletion::delete(&app, request).await)?)
}

#[tauri::command]
pub async fn move_structure_selection<R: Runtime>(
    app: AppHandle<R>,
    request: crate::spaces::structure::selection_transfer::contracts::TransferSelectionRequest,
    editor_resources: Vec<crate::spaces::structure::editor_protection::SpaceEditorResource>,
) -> Result<
    crate::spaces::structure::selection_transfer::contracts::TransferSelectionResponse,
    AppError,
> {
    crate::spaces::structure::selection_transfer::transfer_selection(
        &app,
        request,
        &editor_resources,
    )
    .await
}
