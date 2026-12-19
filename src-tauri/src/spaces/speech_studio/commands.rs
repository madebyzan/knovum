use crate::{foundation::app_error::AppError, spaces::db};

use super::{
    contracts::{CreateSpeechProjectRequest, SpeechProjectOverview},
    project_config::ProjectOutputConfig,
    project_snapshot::SpeechProjectSnapshot,
    repository,
};

fn required(value: &str, field: &str, max: usize) -> Result<(), String> {
    let length = value.trim().chars().count();
    if length == 0 || length > max {
        return Err(format!(
            "{field} must contain between 1 and {max} characters"
        ));
    }
    Ok(())
}

#[tauri::command]
pub async fn list_speech_projects(
    app: tauri::AppHandle,
    space_id: String,
    source_node_id: String,
) -> Result<Vec<SpeechProjectOverview>, AppError> {
    Ok(repository::list_projects(db::pool(&app).await?, &space_id, &source_node_id).await?)
}

#[tauri::command]
pub async fn create_speech_project(
    app: tauri::AppHandle,
    request: CreateSpeechProjectRequest,
) -> Result<SpeechProjectOverview, AppError> {
    create_speech_project_impl(app, request).await
}

async fn create_speech_project_impl(
    app: tauri::AppHandle,
    request: CreateSpeechProjectRequest,
) -> Result<SpeechProjectOverview, AppError> {
    required(&request.title, "Project title", 200)?;
    let config = super::project_config::parse(&request.project_type, &request.output_config)?;
    if let ProjectOutputConfig::Audiobook(config) = &config {
        if !config.chapters.is_empty() || !config.roles.is_empty() {
            return Err("A new audiobook project must start with an empty script".into());
        }
    }
    let project_id = uuid::Uuid::new_v4().to_string();
    let revision_id = uuid::Uuid::new_v4().to_string();
    let source_revision = uuid::Uuid::new_v4().to_string();
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(&app).await?;
    let mut tx = db::begin_write(pool).await?;
    super::project_source::require(&mut tx, &request.space_id, &request.source_node_id, &config)
        .await?;
    if let ProjectOutputConfig::Audiobook(config) = &config {
        super::book_assets::require_cover(
            &mut tx,
            &request.space_id,
            None,
            config.metadata.cover.as_ref(),
        )
        .await?;
    }
    if let ProjectOutputConfig::VideoDubbing(config) = &config {
        super::video_config::require_sources(&mut tx, &request.space_id, None, config).await?;
    }
    sqlx::query(
        "INSERT INTO spaces_speech_projects(id,space_id,source_node_id,project_type,title,active_revision_id,created_at,updated_at) \
         VALUES(?,?,?,?,?,NULL,?,?)",
    )
    .bind(&project_id)
    .bind(&request.space_id)
    .bind(&request.source_node_id)
    .bind(&request.project_type)
    .bind(request.title.trim())
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    sqlx::query(
        "INSERT INTO spaces_speech_project_revisions(id,project_id,revision,source_revision, \
         pronunciation_lexicon,output_config,created_at) VALUES(?,?,1,?,'{}',?,?)",
    )
    .bind(&revision_id)
    .bind(&project_id)
    .bind(source_revision)
    .bind(sqlx::types::Json(&config))
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    sqlx::query("UPDATE spaces_speech_projects SET active_revision_id=? WHERE id=?")
        .bind(&revision_id)
        .bind(&project_id)
        .execute(&mut *tx)
        .await
        .map_err(db::sql_error)?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(
        repository::list_projects(pool, &request.space_id, &request.source_node_id)
            .await?
            .into_iter()
            .find(|project| project.id == project_id)
            .ok_or("Created speech project could not be loaded")?,
    )
}

#[tauri::command]
pub async fn get_speech_project(
    app: tauri::AppHandle,
    project_id: String,
) -> Result<SpeechProjectSnapshot, AppError> {
    Ok(repository::load_project(db::pool(&app).await?, &project_id).await?)
}
