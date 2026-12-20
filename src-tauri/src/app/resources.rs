use knovum_local_resources::{
    self, model_availability,
    model_catalog::{LocalModelAvailability, LocalModelId},
    ModelStatuses, ToolStatus,
};
use serde::Serialize;
use tauri::{plugin::TauriPlugin, AppHandle, Wry};

use crate::foundation::{
    app_error::AppError,
    tauri_paths::{OwnedTauriAppPaths, OwnedTauriSettingsStore, TauriAppPaths, TauriSettingsStore},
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
            list_models,
            crate::local_resources::commands::models::delete_model,
            select_model,
            crate::local_resources::commands::preparation::prepare_resource,
            crate::local_resources::commands::preparation::cancel_preparation,
            crate::local_resources::commands::preparation::list_preparations,
        ])
        .build()
}

#[tauri::command]
async fn get_status(app: AppHandle) -> Result<LocalResourcesStatus, AppError> {
    Ok(crate::foundation::blocking::run(move || {
        let inventory = knovum_local_resources::inventory(
            &TauriAppPaths(&app),
            &TauriSettingsStore::settings(&app),
        )?;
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
async fn list_models(app: AppHandle) -> Result<Vec<LocalModelAvailability>, AppError> {
    Ok(crate::foundation::blocking::run(move || {
        model_availability::list(&TauriAppPaths(&app), &TauriSettingsStore::settings(&app))
    })
    .await?)
}

#[tauri::command]
async fn select_model(app: AppHandle, model: LocalModelId) -> Result<(), AppError> {
    knovum_local_resources::model_selection::select_local_model(
        OwnedTauriAppPaths::shared(&app),
        OwnedTauriSettingsStore::settings(&app),
        model,
    )
    .await
}
