pub(super) mod text;

#[tauri::command]
pub(super) async fn await_runtime(
    app: tauri::AppHandle,
) -> Result<(), crate::foundation::app_error::AppError> {
    Ok(crate::ai::await_runtime(&app).await?)
}
