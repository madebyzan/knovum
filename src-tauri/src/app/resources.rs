use serde::Serialize;
use tauri::{plugin::TauriPlugin, AppHandle, Wry};

use crate::{
    foundation::app_error::AppError,
    local_resources::{
        self,
        model_catalog::{self, LocalModelAvailability, LocalModelId},
        ModelStatuses, ToolStatus,
    },
};

#[derive(Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct LocalResourcesStatus {
    platform: &'static str,
    ffmpeg: ToolStatus,
    yt_dlp: ToolStatus,
    deno: ToolStatus,
    builtin_agent: crate::agent_runtime::runtime::AgentRuntimeStatus,
    has_bundled_inference: bool,
    models: ModelStatuses,
}

pub fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("local-resources")
        .invoke_handler(tauri::generate_handler![
            get_status,
            get_model_catalog,
            crate::local_resources::model_commands::remove_model,
            select_local_model,
            crate::local_resources::preparation::commands::prepare_resources,
            crate::local_resources::preparation::commands::cancel_resource_preparation,
            crate::local_resources::preparation::commands::list_resource_preparations,
        ])
        .build()
}

#[tauri::command]
async fn get_status(app: AppHandle) -> Result<LocalResourcesStatus, AppError> {
    Ok(crate::foundation::blocking::run(move || {
        let inventory = local_resources::inventory(&app)?;
        Ok::<_, String>(LocalResourcesStatus {
            platform: inventory.platform,
            ffmpeg: inventory.ffmpeg,
            yt_dlp: inventory.yt_dlp,
            deno: inventory.deno,
            builtin_agent: crate::agent_runtime::runtime::status(&app),
            has_bundled_inference: inventory.has_bundled_inference,
            models: inventory.models,
        })
    })
    .await?)
}

#[tauri::command]
async fn get_model_catalog(app: AppHandle) -> Result<Vec<LocalModelAvailability>, AppError> {
    Ok(crate::foundation::blocking::run(move || model_catalog::list(&app)).await?)
}

#[tauri::command]
async fn select_local_model(app: AppHandle, model: LocalModelId) -> Result<(), AppError> {
    crate::local_resources::model_selection::select_local_model(app, model).await
}
