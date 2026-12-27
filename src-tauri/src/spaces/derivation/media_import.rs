use knovum_media::acquisition::{contracts::MediaKind, probe::is_http_url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use tauri::{ipc::Channel, AppHandle};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use super::{contracts::ExecutionAuthority, failure, persist_output_node, stage};
use crate::{
    foundation::app_error::AppError,
    spaces::{
        actions::catalog::parameters::ImportMediaKind,
        assets::{
            self,
            import::media::{acquire_url_media, ImportedMedia},
        },
        db,
        ingestion::contracts::sanitize_tags,
        knowledge::validation as node_validation,
        structure,
    },
};

const ENGINE_ID: &str = "knovum-yt-dlp:1";

fn trimmed_non_empty(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|v| !v.is_empty())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImportMediaRequest {
    pub(crate) id: String,
    pub(crate) space_id: String,
    pub(crate) output_node_id: String,
    pub(crate) url: String,
    #[serde(default)]
    pub(crate) kind: ImportMediaKind,
    #[serde(default)]
    pub(crate) title: Option<String>,
    #[serde(default)]
    pub(crate) tags: Option<Vec<String>>,
    #[serde(default)]
    pub(crate) section_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImportedMediaOutput {
    pub(crate) node_id: String,
    pub(crate) kind: &'static str,
    pub(crate) file_name: String,
    pub(crate) data: Value,
}

pub(crate) async fn import_for_action(
    authority: ExecutionAuthority,
    app: AppHandle,
    request: ImportMediaRequest,
    stages: Channel<String>,
    cancellation: &CancellationToken,
) -> Result<ImportedMediaOutput, AppError> {
    match run_pipeline(&authority, &app, &request, &stages, cancellation).await {
        Ok(output) => Ok(output),
        Err(error) => Err(fail_and_discard(&app, &request, error).await),
    }
}

async fn run_pipeline(
    authority: &ExecutionAuthority,
    app: &AppHandle,
    request: &ImportMediaRequest,
    stages: &Channel<String>,
    cancellation: &CancellationToken,
) -> Result<ImportedMediaOutput, AppError> {
    validate_request(request)?;
    start_derivation(app, request, authority).await?;
    execute(app, request, authority, stages, cancellation).await
}

async fn fail_and_discard(
    app: &AppHandle,
    request: &ImportMediaRequest,
    primary: AppError,
) -> AppError {
    let settlement = failure::fail_message(app, &request.id, &primary.message).await;
    let _ = failure::fail_pending(app, &request.output_node_id).await;
    if let Err(err) = structure::deletion::discard_pending_content(
        app,
        structure::deletion::DiscardPendingContentRequest {
            space_id: request.space_id.clone(),
            node_id: request.output_node_id.clone(),
            mutation_id: format!("import-media-discard:{}", request.id),
        },
    )
    .await
    {
        log::debug!(
            "import-media discard skipped for {}: {}",
            request.output_node_id,
            err.message
        );
    }
    failure::with_settlement(primary, settlement)
}

pub(crate) fn validate_request(request: &ImportMediaRequest) -> Result<(), AppError> {
    if request.id.trim().is_empty()
        || request.space_id.trim().is_empty()
        || request.output_node_id.trim().is_empty()
    {
        return Err(AppError::invalid("import-media request is incomplete"));
    }
    let url = request.url.trim();
    if url.is_empty() || url.len() > 4096 || !is_http_url(url) {
        return Err(AppError::invalid(
            "import-media requires a valid HTTP(S) URL",
        ));
    }
    if let Some(tags) = request.tags.as_deref() {
        sanitize_tags(tags)?;
    }
    Ok(())
}

async fn start_derivation(
    app: &AppHandle,
    request: &ImportMediaRequest,
    authority: &ExecutionAuthority,
) -> Result<(), AppError> {
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    if let Some(sec_id) = trimmed_non_empty(request.section_id.as_deref()) {
        let (snapshot, _) =
            structure::repository::load_in_transaction(&mut tx, &request.space_id).await?;
        let exists = snapshot.structure.iter().any(
            |node| matches!(node, structure::StructureNode::Section { id, .. } if id == sec_id),
        );
        if !exists {
            return Err(AppError::invalid(format!(
                "import-media target sectionId `{sec_id}` does not exist in this Space"
            )));
        }
    }
    let now = crate::foundation::clock::unix_time_millis()?;
    sqlx::query(
        "INSERT INTO spaces_knowledge_derivations(
            id,space_id,output_node_id,action_kind,action_version,engine,status,created_at,updated_at
         ) VALUES($1,$2,$3,'import-media',1,$4,'running',$5,$5)",
    )
    .bind(&request.id)
    .bind(&request.space_id)
    .bind(&request.output_node_id)
    .bind(ENGINE_ID)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    tx.commit().await.map_err(db::sql_error)?;
    Ok(())
}

async fn execute(
    app: &AppHandle,
    request: &ImportMediaRequest,
    authority: &ExecutionAuthority,
    stages: &Channel<String>,
    cancellation: &CancellationToken,
) -> Result<ImportedMediaOutput, AppError> {
    let (media_kind, node_kind) = match request.kind {
        ImportMediaKind::Video => (MediaKind::Video, "video"),
        ImportMediaKind::Audio => (MediaKind::Audio, "audio"),
    };
    let display_title = trimmed_non_empty(request.title.as_deref())
        .unwrap_or(request.url.trim())
        .to_owned();
    let stage_channel = stages.clone();
    let imported = acquire_url_media(
        app.clone(),
        Uuid::new_v4().to_string(),
        display_title,
        media_kind,
        request.url.trim().to_owned(),
        Some(cancellation.clone()),
        move |update| stage(&stage_channel, update.stage),
    )
    .await?
    .ok_or_else(|| {
        AppError::invalid(
            "Media URL is not supported by yt-dlp; use capture-webpage for articles or import-resource for direct files",
        )
    })?;

    let commit = settle(app, request, authority, node_kind, &imported, cancellation).await;
    if commit.is_err() {
        cleanup_imported(app, &imported).await;
    }
    let data = commit?;
    Ok(ImportedMediaOutput {
        node_id: request.output_node_id.clone(),
        kind: node_kind,
        file_name: imported.file_name,
        data,
    })
}

async fn settle(
    app: &AppHandle,
    request: &ImportMediaRequest,
    authority: &ExecutionAuthority,
    node_kind: &'static str,
    imported: &ImportedMedia,
    cancellation: &CancellationToken,
) -> Result<Value, AppError> {
    let clean_tags = match request.tags.as_deref() {
        Some(tags) => sanitize_tags(tags)?,
        None => Vec::new(),
    };
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    let data_raw: String = sqlx::query_scalar(
        "SELECT n.data FROM spaces_knowledge_derivations d \
         JOIN spaces_nodes n ON n.id=d.output_node_id \
         WHERE d.id=$1 AND d.status='running'",
    )
    .bind(&request.id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db::sql_error)?
    .ok_or("Media import derivation is no longer running")?;
    let now = crate::foundation::clock::unix_time_millis()?;
    let mut data: Value = serde_json::from_str(&data_raw).map_err(db::json_error)?;
    apply_imported_media(
        &mut data,
        node_kind,
        request.title.as_deref(),
        imported,
        &clean_tags,
    )?;
    node_validation::normalize_node(&mut tx, &request.space_id, node_kind, &mut data).await?;
    node_validation::validate_node(&mut tx, &request.space_id, node_kind, &data).await?;
    persist_output_node(&mut tx, &request.output_node_id, &data, now).await?;
    if let Some(sec_id) = trimmed_non_empty(request.section_id.as_deref()) {
        move_into_section(&mut tx, &request.space_id, &request.output_node_id, sec_id).await?;
    }
    sqlx::query(
        "UPDATE spaces_knowledge_derivations SET status='completed',completed_at=$1,updated_at=$1 WHERE id=$2",
    )
    .bind(now)
    .bind(&request.id)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("Media import was cancelled"));
    }
    tx.commit().await.map_err(db::sql_error)?;
    Ok(data)
}

async fn move_into_section(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    space_id: &str,
    node_id: &str,
    section_id: &str,
) -> Result<(), AppError> {
    let (mut snapshot, revision) = structure::repository::load_in_transaction(tx, space_id).await?;
    let Some(structure_id) = snapshot.structure.iter().find_map(|node| match node {
        structure::StructureNode::Content { id, node_id: n, .. } if n == node_id => {
            Some(id.clone())
        }
        _ => None,
    }) else {
        return Ok(());
    };
    let before = structure::history::capture(tx, space_id, &snapshot).await?;
    structure::place_structure_nodes_into_section(&mut snapshot, section_id, &[structure_id])?;
    let _ = structure::repository::save_in_transaction(tx, space_id, revision, None, &mut snapshot)
        .await?;
    let after = structure::history::capture(tx, space_id, &snapshot).await?;
    structure::history::record(tx, space_id, &before, &after).await?;
    Ok(())
}

fn apply_imported_media(
    data: &mut Value,
    node_kind: &'static str,
    title_override: Option<&str>,
    imported: &ImportedMedia,
    tags: &[String],
) -> Result<(), AppError> {
    let map: &mut Map<String, Value> = data
        .as_object_mut()
        .ok_or("Pending media node payload must be an object")?;
    let title = title_override
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(&imported.title);
    map.insert("kind".into(), json!(node_kind));
    map.insert("title".into(), json!(title));
    map.insert("fileName".into(), json!(imported.file_name));
    map.insert("assetPath".into(), json!(imported.asset_path));
    map.insert("sizeBytes".into(), json!(imported.size_bytes));
    map.insert("modifiedAt".into(), json!(imported.modified_at));
    map.insert("sourceRevision".into(), json!(imported.source_revision));
    map.insert(
        "origin".into(),
        serde_json::to_value(&imported.origin).map_err(db::json_error)?,
    );
    for (key, value) in [
        ("creator", imported.creator.as_deref().map(|v| json!(v))),
        (
            "durationSeconds",
            imported.duration_seconds.map(|v| json!(v)),
        ),
        ("intrinsicWidth", imported.intrinsic_width.map(|v| json!(v))),
        (
            "intrinsicHeight",
            imported.intrinsic_height.map(|v| json!(v)),
        ),
        (
            "previewPath",
            imported.preview_path.as_deref().map(|v| json!(v)),
        ),
    ] {
        if let Some(v) = value {
            map.insert(key.into(), v);
        }
    }
    if !tags.is_empty() {
        map.insert("tags".into(), json!(tags));
    }
    for key in ["processingState", "derivationState", "derivationError"] {
        map.remove(key);
    }
    Ok(())
}

async fn cleanup_imported(app: &AppHandle, imported: &ImportedMedia) {
    let paths: Vec<String> = std::iter::once(imported.asset_path.clone())
        .chain(imported.preview_path.clone())
        .collect();
    let app_clone = app.clone();
    let _ = crate::foundation::blocking::run(move || {
        for path in paths {
            let _ = assets::files::remove_asset(&app_clone, path.into());
        }
        Ok::<(), String>(())
    })
    .await;
}
