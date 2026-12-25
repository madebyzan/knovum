use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};

use super::{
    assets,
    contracts::{
        PublishCompanionSnapshot, PublishDeliveryChannel, PublishDispatchPayload,
        PublishDispatchStatus, PublishJobUpdate, PublishRecord, PublishSourceNode,
        StagedPublishAsset, MAX_PUBLISH_TAGS,
    },
    dispatch_queue, embedded_browser, managed_chrome, media_prep,
    metrics_contracts::{NodePublishSummary, PublishMetricsSyncUpdate},
    metrics_sync, node_summaries,
    platform::SocialPlatformId,
    repository,
    requests::{
        CollectPublishSourcesRequest, CreatePublishDispatchRequest, ExportPublishBundleRequest,
        ListNodePublishSummariesRequest, ListPublishRecordsRequest,
        NavigateEmbeddedPublishBrowserRequest, OpenEmbeddedPublishBrowserRequest,
        OpenManagedChromeLoginRequest, PreparePublishCoverRequest, StagePublishAssetRequest,
        StagePublishMediaFileRequest, StartPublishMetricsSyncRequest,
        SyncEmbeddedPublishBrowserRequest, UpdatePublishRecordStatusRequest,
    },
    source_bundle,
};
use crate::{
    foundation::{
        app_error::{AppError, AppErrorCode},
        tauri_events::PUBLISH_JOB_UPDATED,
    },
    spaces::db,
};

fn bad_request(message: impl Into<String>) -> AppError {
    AppError::new(AppErrorCode::InvalidArgument, message.into())
}

fn op_failed(message: impl Into<String>) -> AppError {
    AppError::new(AppErrorCode::OperationFailed, message.into())
}

pub(crate) fn compute_content_hash(
    platform_id: SocialPlatformId,
    payload: &PublishDispatchPayload,
    assets: &[StagedPublishAsset],
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(platform_id.as_str().as_bytes());
    hasher.update(payload.title.as_bytes());
    hasher.update(payload.body_markdown.as_bytes());
    hasher.update(payload.plain_text.as_bytes());
    for seg in &payload.thread_items {
        hasher.update(seg.text.as_bytes());
    }
    for asset in assets {
        hasher.update(asset.file_name.as_bytes());
        hasher.update(asset.byte_size.to_le_bytes());
    }
    hex::encode(&hasher.finalize()[..12])
}

async fn execute_create_dispatch(
    app: &AppHandle,
    request: CreatePublishDispatchRequest,
) -> Result<PublishRecord, AppError> {
    if !request.user_confirmed_outbound {
        return Err(bad_request(
            "Explicit user confirmation is required before content leaves the local workspace",
        ));
    }
    if request.payload.tags.len() > MAX_PUBLISH_TAGS {
        return Err(bad_request(format!(
            "At most {MAX_PUBLISH_TAGS} tags can be included per publish payload"
        )));
    }
    let verified_assets =
        assets::validate_approved_assets(app, &request.approved_assets).map_err(bad_request)?;
    let now = crate::foundation::clock::unix_time_millis().map_err(op_failed)?;
    let content_hash =
        compute_content_hash(request.platform_id, &request.payload, &verified_assets);
    let dispatch_hub = dispatch_queue::hub(app);
    let superseded = if request.force {
        Vec::new()
    } else {
        dispatch_hub
            .supersede_or_reject_active(&request.space_id, request.platform_id, now)
            .map_err(bad_request)?
    };
    let pool = db::pool(app).await.map_err(op_failed)?;
    for stale_id in superseded {
        let _ = repository::update_status(
            pool,
            &request.space_id,
            &stale_id,
            PublishDispatchStatus::Cancelled,
            None,
            Some("Superseded by a newer publish request"),
            now,
        )
        .await;
    }

    let record = PublishRecord {
        id: format!("pub-{}", uuid::Uuid::new_v4().simple()),
        space_id: request.space_id.clone(),
        space_title: None,
        platform_id: request.platform_id,
        delivery_channel: request.delivery_channel,
        status: PublishDispatchStatus::Queued,
        failure_category: None,
        diagnostics: Vec::new(),
        screenshot_path: None,
        content_hash: content_hash.clone(),
        scheduled_at: request.payload.scheduled_at,
        payload: request.payload.clone(),
        external_url: None,
        error_message: None,
        sources: request.sources,
        latest_metrics: None,
        has_source_drift: false,
        created_at: now,
        updated_at: now,
        published_at: None,
    };
    repository::insert_record(pool, &record)
        .await
        .map_err(op_failed)?;

    let enqueue_for_extension =
        request.delivery_channel == PublishDeliveryChannel::BrowserExtension;
    let queued = dispatch_hub.register_job(dispatch_queue::RegisterJobInput {
        record_id: record.id.clone(),
        space_id: record.space_id.clone(),
        platform_id: record.platform_id,
        payload: request.payload,
        approved_assets: &verified_assets,
        created_at: now,
        enqueue_for_extension,
    });
    if request.delivery_channel == PublishDeliveryChannel::ManagedChromeCdp {
        managed_chrome::spawn_managed_cdp_job(app.clone(), queued);
    }

    let _ = app.emit(
        PUBLISH_JOB_UPDATED,
        PublishJobUpdate {
            record_id: record.id.clone(),
            space_id: record.space_id.clone(),
            platform_id: record.platform_id,
            delivery_channel: record.delivery_channel,
            status: record.status,
            failure_category: None,
            diagnostics: Vec::new(),
            screenshot_path: None,
            step_message: None,
            external_url: None,
            error_message: None,
            updated_at: now,
        },
    );
    Ok(record)
}

#[tauri::command]
pub async fn collect_publish_sources(
    app: AppHandle,
    request: CollectPublishSourcesRequest,
) -> Result<Vec<PublishSourceNode>, AppError> {
    source_bundle::collect(&app, &request.space_id, &request.node_ids)
        .await
        .map_err(op_failed)
}

#[tauri::command]
pub fn stage_publish_asset(
    app: AppHandle,
    request: StagePublishAssetRequest,
) -> Result<StagedPublishAsset, AppError> {
    assets::stage_rendered_asset(&app, request).map_err(bad_request)
}

#[tauri::command]
pub async fn stage_publish_media_file(
    app: AppHandle,
    request: StagePublishMediaFileRequest,
) -> Result<StagedPublishAsset, AppError> {
    let file_path = request.file_path;
    crate::foundation::blocking::run(move || assets::stage_local_media_file(&app, &file_path))
        .await
        .map_err(bad_request)
}

#[tauri::command]
pub async fn prepare_publish_cover(
    app: AppHandle,
    request: PreparePublishCoverRequest,
) -> Result<StagedPublishAsset, AppError> {
    let source = request.source_asset_path;
    let aspect = request.aspect;
    crate::foundation::blocking::run(move || {
        media_prep::render_cover_variant(&app, &source, &aspect)
    })
    .await
    .map_err(bad_request)
}

#[tauri::command]
pub async fn create_publish_dispatch(
    app: AppHandle,
    request: CreatePublishDispatchRequest,
) -> Result<PublishRecord, AppError> {
    execute_create_dispatch(&app, request).await
}

#[tauri::command]
pub async fn update_publish_record_status(
    app: AppHandle,
    request: UpdatePublishRecordStatusRequest,
) -> Result<PublishRecord, AppError> {
    let now = crate::foundation::clock::unix_time_millis().map_err(op_failed)?;
    let pool = db::pool(&app).await.map_err(op_failed)?;
    let updated = repository::update_status(
        pool,
        &request.space_id,
        &request.record_id,
        request.status,
        request.external_url.as_deref(),
        request.error_message.as_deref(),
        now,
    )
    .await
    .map_err(op_failed)?;
    dispatch_queue::hub(&app).update_job_state(&request.record_id, request.status, now);
    Ok(updated)
}

#[tauri::command]
pub async fn list_publish_records(
    app: AppHandle,
    request: ListPublishRecordsRequest,
) -> Result<Vec<PublishRecord>, AppError> {
    let pool = db::pool(&app).await.map_err(op_failed)?;
    repository::list_records(pool, &request)
        .await
        .map_err(op_failed)
}

#[tauri::command]
pub async fn list_node_publish_summaries(
    app: AppHandle,
    request: ListNodePublishSummariesRequest,
) -> Result<Vec<NodePublishSummary>, AppError> {
    let pool = db::pool(&app).await.map_err(op_failed)?;
    node_summaries::list_space_node_summaries(pool, &request.space_id)
        .await
        .map_err(op_failed)
}

#[tauri::command]
pub async fn start_publish_metrics_sync(
    app: AppHandle,
    request: StartPublishMetricsSyncRequest,
) -> Result<PublishMetricsSyncUpdate, AppError> {
    metrics_sync::start_metrics_sync(&app, request)
        .await
        .map_err(op_failed)
}

#[tauri::command]
pub async fn delete_publish_record(
    app: AppHandle,
    space_id: String,
    record_id: String,
) -> Result<(), AppError> {
    let pool = db::pool(&app).await.map_err(op_failed)?;
    repository::delete_record(pool, &space_id, &record_id)
        .await
        .map_err(op_failed)
}

#[tauri::command]
pub fn export_publish_bundle(
    app: AppHandle,
    request: ExportPublishBundleRequest,
) -> Result<String, AppError> {
    assets::export_bundle(&app, request).map_err(op_failed)
}

#[tauri::command]
pub fn get_publish_companion_status(app: AppHandle) -> Result<PublishCompanionSnapshot, AppError> {
    let now = crate::foundation::clock::unix_time_millis().map_err(op_failed)?;
    Ok(dispatch_queue::hub(&app).snapshot(now))
}

#[tauri::command]
pub fn open_managed_chrome_login(
    app: AppHandle,
    request: OpenManagedChromeLoginRequest,
) -> Result<(), AppError> {
    managed_chrome::open_login_tab(&app, request.platform_id).map_err(op_failed)
}

#[tauri::command]
pub async fn open_embedded_publish_browser(
    app: AppHandle,
    request: OpenEmbeddedPublishBrowserRequest,
) -> Result<(), AppError> {
    embedded_browser::show_child_webview(&app, &request.tab_id, &request.url, &request.bounds)
        .map_err(op_failed)
}

#[tauri::command]
pub async fn sync_embedded_publish_browser(
    app: AppHandle,
    request: SyncEmbeddedPublishBrowserRequest,
) -> Result<(), AppError> {
    let label = embedded_browser::embedded_label(&request.tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    if !request.visible {
        return webview.hide().map_err(|e| op_failed(e.to_string()));
    }
    embedded_browser::sync_embedded_bounds(&app, &request.tab_id, &request.bounds, true)
        .map_err(op_failed)
}

#[tauri::command]
pub fn navigate_embedded_publish_browser(
    app: AppHandle,
    request: NavigateEmbeddedPublishBrowserRequest,
) -> Result<(), AppError> {
    let label = embedded_browser::embedded_label(&request.tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    match request.action.as_str() {
        "back" => webview
            .eval("window.history.back()")
            .map_err(|e| op_failed(e.to_string())),
        "forward" => webview
            .eval("window.history.forward()")
            .map_err(|e| op_failed(e.to_string())),
        "reload" => webview.reload().map_err(|e| op_failed(e.to_string())),
        other => Err(bad_request(format!(
            "Unsupported browser navigation action: {other}"
        ))),
    }
}

#[tauri::command]
pub async fn close_embedded_publish_browser(
    app: AppHandle,
    tab_id: String,
) -> Result<(), AppError> {
    let label = embedded_browser::embedded_label(&tab_id);
    if let Some(webview) = app.get_webview(&label) {
        webview.close().map_err(|e| op_failed(e.to_string()))?;
    }
    Ok(())
}
