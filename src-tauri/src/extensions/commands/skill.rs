use knovum_extensions::{
    contracts::{AgentSkillFile, ExtensionChange, SkillContent, SkillRevision},
    skill_operations as domain,
};
use knovum_foundation::app_error::AppResult;
use tauri::AppHandle;

use super::super::runtime;

#[tauri::command]
pub async fn list_skills(app: AppHandle) -> AppResult<Vec<SkillRevision>> {
    domain::list_skills(runtime(&app)).await
}

#[tauri::command]
pub async fn read_skill(app: AppHandle, skill_id: String) -> AppResult<SkillContent> {
    domain::read_skill(runtime(&app), skill_id).await
}

#[tauri::command]
pub async fn read_skill_file(
    app: AppHandle,
    skill_id: String,
    path: String,
) -> AppResult<AgentSkillFile> {
    domain::read_skill_file(runtime(&app), skill_id, path).await
}

#[tauri::command]
pub async fn create_skill(
    app: AppHandle,
    name: String,
    markdown: String,
) -> AppResult<ExtensionChange<SkillRevision>> {
    domain::create_skill(runtime(&app), name, markdown).await
}

#[tauri::command]
pub async fn save_skill_revision(
    app: AppHandle,
    skill_id: String,
    expected_digest: String,
    markdown: String,
) -> AppResult<ExtensionChange<SkillRevision>> {
    domain::save_skill_revision(runtime(&app), skill_id, expected_digest, markdown).await
}

#[tauri::command]
pub async fn import_skill(
    app: AppHandle,
    path: String,
) -> AppResult<ExtensionChange<SkillRevision>> {
    domain::import_skill(runtime(&app), path).await
}

#[tauri::command]
pub async fn export_skill(app: AppHandle, skill_id: String, path: String) -> AppResult<()> {
    domain::export_skill(runtime(&app), skill_id, path).await
}

#[tauri::command]
pub async fn duplicate_skill(
    app: AppHandle,
    skill_id: String,
) -> AppResult<ExtensionChange<SkillRevision>> {
    domain::duplicate_skill(runtime(&app), skill_id).await
}

#[tauri::command]
pub async fn enable_skill(app: AppHandle, skill_id: String) -> AppResult<()> {
    domain::enable_skill(runtime(&app), skill_id).await
}

#[tauri::command]
pub async fn disable_skill(app: AppHandle, skill_id: String) -> AppResult<()> {
    domain::disable_skill(runtime(&app), skill_id).await
}

#[tauri::command]
pub async fn delete_skill(app: AppHandle, skill_id: String) -> AppResult<ExtensionChange<()>> {
    domain::delete_skill(runtime(&app), skill_id).await
}
