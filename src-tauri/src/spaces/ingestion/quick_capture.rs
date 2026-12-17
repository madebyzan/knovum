use std::collections::BTreeMap;
use std::path::PathBuf;

use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine};
use serde::{Deserialize, Serialize};
use sqlx::Row;
use tauri::{AppHandle, Emitter, Webview};
use tauri_plugin_fs::FsExt;
use ts_rs::TS;

use super::{
    capture::{capture_binary_into_space, capture_into_space},
    contracts::{
        BinaryCaptureRequest, CaptureOutcome, CaptureRequest, KnowledgeMatchRequest,
        KnowledgeMatchResponse,
    },
    knowledge_match::match_knowledge,
};
use crate::{
    foundation::{
        app_error::{AppError, AppErrorCode, AppResult},
        blocking,
        local_http::StreamedBodyFile,
        tauri_events::SPACES_EXTERNAL_CHANGED,
    },
    spaces::{
        assets::asset_directory,
        db,
        structure::{commands::undo_space_edit, edit_contract::SpaceEditHistoryRequest},
    },
};

const QUICK_CAPTURE_ACTOR: &str = "quick-capture";
const MAX_QUICK_FILE_BYTES: u64 = 100 * 1024 * 1024;
const MAX_QUICK_IMAGE_BYTES: usize = 20 * 1024 * 1024;

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub(crate) struct QuickCaptureSection {
    pub(crate) section_id: String,
    pub(crate) title: String,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub(crate) struct QuickCaptureDestination {
    pub(crate) space_id: String,
    pub(crate) kind: String,
    pub(crate) title: String,
    pub(crate) last_opened_at: i64,
    pub(crate) sections: Vec<QuickCaptureSection>,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) struct QuickFileCaptureRequest {
    pub(crate) file_path: String,
    #[serde(default)]
    pub(crate) space_id: Option<String>,
    #[serde(default)]
    pub(crate) section_id: Option<String>,
    #[serde(default)]
    pub(crate) title: Option<String>,
    #[serde(default)]
    pub(crate) tags: Vec<String>,
    #[serde(default)]
    pub(crate) idempotency_key: Option<String>,
}

#[derive(Clone, Debug, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) struct QuickImageBytesCaptureRequest {
    pub(crate) base64_data: String,
    pub(crate) content_type: String,
    #[serde(default)]
    pub(crate) file_name: Option<String>,
    #[serde(default)]
    pub(crate) space_id: Option<String>,
    #[serde(default)]
    pub(crate) section_id: Option<String>,
    #[serde(default)]
    pub(crate) title: Option<String>,
    #[serde(default)]
    pub(crate) tags: Vec<String>,
    #[serde(default)]
    pub(crate) idempotency_key: Option<String>,
}

#[tauri::command]
pub(crate) async fn capture_quick_content(
    app: AppHandle,
    request: CaptureRequest,
) -> AppResult<CaptureOutcome> {
    capture_into_space(&app, QUICK_CAPTURE_ACTOR, None, request).await
}

#[tauri::command]
pub(crate) async fn capture_quick_file(
    app: AppHandle,
    webview: Webview,
    request: QuickFileCaptureRequest,
) -> AppResult<CaptureOutcome> {
    let source_path = PathBuf::from(request.file_path.trim());
    if !webview.fs_scope().is_allowed(&source_path) {
        return Err(AppError::new(
            AppErrorCode::PermissionDenied,
            "Selected file is not authorized for Quick Capture",
        ));
    }
    let (binary_request, streamed) = prepare_local_file_capture(&app, source_path, request).await?;
    capture_binary_into_space(&app, QUICK_CAPTURE_ACTOR, None, binary_request, streamed).await
}

#[tauri::command]
pub(crate) async fn capture_quick_image_bytes(
    app: AppHandle,
    request: QuickImageBytesCaptureRequest,
) -> AppResult<CaptureOutcome> {
    let (binary_request, streamed) = prepare_image_bytes_capture(&app, request).await?;
    capture_binary_into_space(&app, QUICK_CAPTURE_ACTOR, None, binary_request, streamed).await
}

#[tauri::command]
pub(crate) async fn match_quick_capture_knowledge(
    app: AppHandle,
    request: KnowledgeMatchRequest,
) -> AppResult<KnowledgeMatchResponse> {
    match_knowledge(&app, None, request).await
}

#[tauri::command]
pub(crate) async fn list_quick_capture_destinations(
    app: AppHandle,
) -> AppResult<Vec<QuickCaptureDestination>> {
    query_destinations(&app).await
}

#[tauri::command]
pub(crate) async fn undo_quick_capture(
    app: AppHandle,
    space_id: String,
    expected_edit_revision: i64,
) -> AppResult<()> {
    let request = SpaceEditHistoryRequest {
        space_id: space_id.clone(),
        expected_edit_revision,
    };
    undo_space_edit(app.clone(), request, Vec::new()).await?;
    let _ = app.emit(SPACES_EXTERNAL_CHANGED, &space_id);
    Ok(())
}

async fn prepare_local_file_capture(
    app: &AppHandle,
    source_path: PathBuf,
    request: QuickFileCaptureRequest,
) -> AppResult<(BinaryCaptureRequest, StreamedBodyFile)> {
    let file_name = source_path
        .file_name()
        .and_then(|name| name.to_str())
        .map(str::to_string);
    let content_type = mime_guess::from_path(&source_path)
        .first_or_octet_stream()
        .essence_str()
        .to_string();
    let app_handle = app.clone();
    let streamed = blocking::run(move || {
        let target_dir = asset_directory(&app_handle)?;
        StreamedBodyFile::from_local_file(&target_dir, &source_path, MAX_QUICK_FILE_BYTES)
            .map_err(|error| error.to_string())
    })
    .await?;
    let binary_request = BinaryCaptureRequest {
        space_id: request.space_id,
        section_id: request.section_id,
        title: request.title,
        file_name,
        tags: request.tags,
        idempotency_key: request.idempotency_key,
        content_type,
    };
    Ok((binary_request, streamed))
}

async fn prepare_image_bytes_capture(
    app: &AppHandle,
    request: QuickImageBytesCaptureRequest,
) -> AppResult<(BinaryCaptureRequest, StreamedBodyFile)> {
    let raw_b64 = request
        .base64_data
        .split_once(',')
        .map_or(request.base64_data.as_str(), |(_, data)| data);
    let bytes = BASE64_STANDARD
        .decode(raw_b64.trim())
        .map_err(|error| AppError::invalid(format!("Invalid image payload: {error}")))?;
    if bytes.is_empty() || bytes.len() > MAX_QUICK_IMAGE_BYTES {
        return Err(AppError::invalid("Image payload exceeds supported size"));
    }
    let app_handle = app.clone();
    let streamed = blocking::run(move || {
        let target_dir = asset_directory(&app_handle)?;
        StreamedBodyFile::from_bytes(&target_dir, &bytes).map_err(|error| error.to_string())
    })
    .await?;
    let binary_request = BinaryCaptureRequest {
        space_id: request.space_id,
        section_id: request.section_id,
        title: request.title,
        file_name: request.file_name,
        tags: request.tags,
        idempotency_key: request.idempotency_key,
        content_type: request.content_type,
    };
    Ok((binary_request, streamed))
}

async fn query_destinations(app: &AppHandle) -> AppResult<Vec<QuickCaptureDestination>> {
    let pool = db::pool(app).await?;
    let space_rows = sqlx::query(
        "SELECT id, kind, title, last_opened_at FROM spaces \
         WHERE archived_at IS NULL \
         ORDER BY CASE kind WHEN 'inbox' THEN 0 ELSE 1 END, last_opened_at DESC, created_at ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let section_rows = sqlx::query(
        "SELECT id, space_id, title FROM spaces_structure_nodes \
         WHERE kind = 'section' AND deleted_at IS NULL \
         ORDER BY space_id, order_index, id",
    )
    .fetch_all(pool)
    .await
    .map_err(db::sql_error)?;

    let mut sections_by_space: BTreeMap<String, Vec<QuickCaptureSection>> = BTreeMap::new();
    for row in section_rows {
        let space_id: String = row.try_get("space_id").map_err(db::sql_error)?;
        let section_id: String = row.try_get("id").map_err(db::sql_error)?;
        let title: Option<String> = row.try_get("title").map_err(db::sql_error)?;
        let label = title
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .unwrap_or_else(|| "Section".to_string());
        sections_by_space
            .entry(space_id)
            .or_default()
            .push(QuickCaptureSection {
                section_id,
                title: label,
            });
    }

    let mut destinations = Vec::with_capacity(space_rows.len());
    for row in space_rows {
        let space_id: String = row.try_get("id").map_err(db::sql_error)?;
        destinations.push(QuickCaptureDestination {
            sections: sections_by_space.remove(&space_id).unwrap_or_default(),
            space_id,
            kind: row.try_get("kind").map_err(db::sql_error)?,
            title: row.try_get("title").map_err(db::sql_error)?,
            last_opened_at: row.try_get("last_opened_at").map_err(db::sql_error)?,
        });
    }
    Ok(destinations)
}
