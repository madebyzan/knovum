use crate::{foundation::app_error::AppError, spaces::db};

use super::{
    contracts::{
        parse_synthesis_config, CreatePresetVoiceRequest, CreateSpeechProjectRequest,
        SpeechProjectOverview, SpeechProjectSnapshot, VoiceLibraryRevision,
    },
    project_config::ProjectOutputConfig,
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
pub async fn list_voice_revisions(
    app: tauri::AppHandle,
) -> Result<Vec<VoiceLibraryRevision>, AppError> {
    Ok(repository::list_voices(db::pool(&app).await?).await?)
}

#[tauri::command]
pub async fn create_preset_voice(
    app: tauri::AppHandle,
    request: CreatePresetVoiceRequest,
) -> Result<VoiceLibraryRevision, AppError> {
    create_preset_voice_impl(app, request).await
}

async fn create_preset_voice_impl(
    app: tauri::AppHandle,
    request: CreatePresetVoiceRequest,
) -> Result<VoiceLibraryRevision, AppError> {
    required(&request.name, "Voice name", 120)?;
    required(&request.preset_voice_id, "Preset voice", 120)?;
    required(&request.engine_id, "Engine identity", 160)?;
    required(&request.model_spec_id, "Model specification", 240)?;
    required(&request.language, "Language", 32)?;
    if request.engine_id != "moss_nano" {
        return Err("Preset voices require the MossNano synthesis engine".into());
    }
    if request.model_spec_id != super::execution::MOSS_NANO_MODEL_SPEC_ID {
        return Err("Preset voice model specification is not supported".into());
    }
    super::preset_voices::require(&request.preset_voice_id, &request.language)?;
    let parsed_config = parse_synthesis_config(&request.synthesis_config)?;
    if parsed_config.sample_rate != 48_000 {
        return Err("MossNano voices require 48 kHz synthesis".into());
    }
    let profile_id = uuid::Uuid::new_v4().to_string();
    let revision_id = uuid::Uuid::new_v4().to_string();
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(&app).await?;
    let mut tx = db::begin_write(pool).await?;
    sqlx::query(
        "INSERT INTO spaces_voice_profiles(id,name,source_kind,active_revision_id,created_at,updated_at) \
         VALUES(?,?,'preset',NULL,?,?)",
    )
    .bind(&profile_id)
    .bind(request.name.trim())
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    sqlx::query(
        "INSERT INTO spaces_voice_revisions(id,profile_id,revision,engine_id,model_spec_id,language, \
         preset_voice_id,synthesis_config,authorization,created_at) VALUES(?,?,1,?,?,?,?,?,'{}',?)",
    )
    .bind(&revision_id)
    .bind(&profile_id)
    .bind(request.engine_id.trim())
    .bind(request.model_spec_id.trim())
    .bind(request.language.trim())
    .bind(request.preset_voice_id.trim())
    .bind(sqlx::types::Json(&parsed_config))
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    sqlx::query("UPDATE spaces_voice_profiles SET active_revision_id=? WHERE id=?")
        .bind(&revision_id)
        .bind(&profile_id)
        .execute(&mut *tx)
        .await
        .map_err(db::sql_error)?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(repository::list_voices(pool)
        .await?
        .into_iter()
        .find(|profile| profile.profile_id == profile_id)
        .ok_or("Created voice profile could not be loaded")?)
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
