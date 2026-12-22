use tauri::{AppHandle, Runtime};

use crate::{
    foundation::app_error::AppError,
    spaces::{
        ai_policy::{self, SpaceAiPolicy},
        db,
    },
};

#[tauri::command]
pub async fn get_space_ai_policy<R: Runtime>(
    app: AppHandle<R>,
    space_id: String,
) -> Result<SpaceAiPolicy, AppError> {
    let pool = db::pool(&app).await.map_err(AppError::internal)?;
    ai_policy::load(pool, &space_id).await
}

#[tauri::command]
pub async fn save_space_ai_policy<R: Runtime>(
    app: AppHandle<R>,
    policy: SpaceAiPolicy,
) -> Result<SpaceAiPolicy, AppError> {
    let pool = db::pool(&app).await.map_err(AppError::internal)?;
    ai_policy::save(pool, policy).await
}
