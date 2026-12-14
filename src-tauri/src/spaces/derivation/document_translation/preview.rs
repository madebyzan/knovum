use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex},
};

use serde::{Deserialize, Serialize};
use tauri::{ipc::Channel, AppHandle};
use tokio_util::sync::CancellationToken;

use super::{engine, source_extract};
use crate::{
    ai::{contracts::ExecutionCapability, settings, tasks::TaskTarget},
    foundation::app_error::AppError,
    spaces::db,
};

const TRANSLATION_TEMPERATURE: f64 = 0.2;

static ACTIVE_PREVIEWS: LazyLock<Mutex<HashMap<String, CancellationToken>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Deserialize, ts_rs::TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct TranslateNodePreviewRequest {
    pub job_id: String,
    pub space_id: String,
    pub node_id: String,
    pub target_language: String,
    #[serde(default)]
    pub source_language: Option<String>,
    #[serde(default = "default_preserve")]
    pub preserve_target_language_segments: bool,
    #[serde(default)]
    pub target: Option<TaskTarget>,
}

fn default_preserve() -> bool {
    true
}

#[derive(Serialize, ts_rs::TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase")]
pub(crate) struct TranslateNodePreviewResponse {
    pub detected_source_language: Option<String>,
    pub translated_title: String,
    pub translated_markdown: String,
    pub warnings: Vec<String>,
}

#[tauri::command]
pub async fn translate_node_preview(
    app: AppHandle,
    request: TranslateNodePreviewRequest,
    on_progress: Channel<u8>,
) -> Result<TranslateNodePreviewResponse, AppError> {
    run_preview(&app, request, on_progress).await
}

#[tauri::command]
pub fn cancel_node_translation_preview(job_id: String) -> Result<(), AppError> {
    if let Ok(guard) = ACTIVE_PREVIEWS.lock() {
        if let Some(token) = guard.get(&job_id) {
            token.cancel();
        }
    }
    Ok(())
}

async fn run_preview(
    app: &AppHandle,
    request: TranslateNodePreviewRequest,
    on_progress: Channel<u8>,
) -> Result<TranslateNodePreviewResponse, AppError> {
    if request.job_id.trim().is_empty() {
        return Err(AppError::invalid("jobId is required"));
    }
    let selection = match request.target {
        Some(explicit) => explicit.with_temperature(TRANSLATION_TEMPERATURE),
        None => {
            settings::default_selection(app, crate::ai::contracts::RoutingPurpose::Translation)?
        }
    };
    let target = settings::resolve_task(app, selection, ExecutionCapability::TextGeneration)?;
    let pool = db::pool(app).await?;
    let source =
        source_extract::load_node_source(pool, &request.space_id, &request.node_id).await?;
    let token = CancellationToken::new();
    let _lease = PreviewLease::register(request.job_id.clone(), token.clone());
    let options = engine::TranslationOptions {
        target_language: &request.target_language,
        source_language: request.source_language.as_deref(),
        preserve_target_language_segments: request.preserve_target_language_segments,
        explicit_title: None,
    };
    let translated =
        engine::translate_document(app, &target, &source, &options, &token, move |progress| {
            let _ = on_progress.send(progress);
        })
        .await?;
    Ok(TranslateNodePreviewResponse {
        detected_source_language: translated.detected_source_language,
        translated_title: translated.title,
        translated_markdown: translated.markdown,
        warnings: translated.warnings,
    })
}

struct PreviewLease {
    job_id: String,
}

impl PreviewLease {
    fn register(job_id: String, token: CancellationToken) -> Self {
        if let Ok(mut guard) = ACTIVE_PREVIEWS.lock() {
            if let Some(previous) = guard.insert(job_id.clone(), token) {
                previous.cancel();
            }
        }
        Self { job_id }
    }
}

impl Drop for PreviewLease {
    fn drop(&mut self) {
        if let Ok(mut guard) = ACTIVE_PREVIEWS.lock() {
            guard.remove(&self.job_id);
        }
    }
}
