use tauri::{AppHandle, Emitter, Manager};

use super::{
    assets,
    contracts::{
        PublishCompanionSnapshot, PublishDeliveryChannel, PublishDispatchStatus, PublishJobUpdate,
        PublishRecord, PublishSourceNode, StagedPublishAsset, MAX_PUBLISH_TAGS,
    },
    dispatch_queue, embedded_browser, repository,
    requests::{
        CollectPublishSourcesRequest, CreatePublishDispatchRequest, ExportPublishBundleRequest,
        FillEmbeddedPublishBrowserRequest, ListPublishRecordsRequest,
        NavigateEmbeddedPublishBrowserRequest, OpenEmbeddedPublishBrowserRequest,
        StagePublishAssetRequest, StagePublishMediaFileRequest, SyncEmbeddedPublishBrowserRequest,
        UpdatePublishRecordStatusRequest,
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
    let initial_status = match request.delivery_channel {
        PublishDeliveryChannel::BrowserExtension => PublishDispatchStatus::Queued,
        PublishDeliveryChannel::BuiltinBrowser => PublishDispatchStatus::OpeningBrowser,
        PublishDeliveryChannel::ClipboardAndOpen => PublishDispatchStatus::FallbackCopied,
    };
    let record = PublishRecord {
        id: format!("pub-{}", uuid::Uuid::new_v4().simple()),
        space_id: request.space_id.clone(),
        platform_id: request.platform_id,
        delivery_channel: request.delivery_channel,
        status: initial_status,
        payload: request.payload.clone(),
        external_url: None,
        error_message: None,
        sources: request.sources,
        created_at: now,
        updated_at: now,
        published_at: None,
    };
    let pool = db::pool(app).await.map_err(op_failed)?;
    repository::insert_record(pool, &record)
        .await
        .map_err(op_failed)?;

    match request.delivery_channel {
        PublishDeliveryChannel::BrowserExtension => {
            dispatch_queue::hub(app).enqueue(
                record.id.clone(),
                record.space_id.clone(),
                record.platform_id,
                request.payload,
                &verified_assets,
                now,
            );
        }
        PublishDeliveryChannel::BuiltinBrowser | PublishDeliveryChannel::ClipboardAndOpen => {}
    }

    let _ = app.emit(
        PUBLISH_JOB_UPDATED,
        PublishJobUpdate {
            record_id: record.id.clone(),
            space_id: record.space_id.clone(),
            platform_id: record.platform_id,
            delivery_channel: record.delivery_channel,
            status: record.status,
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
    dispatch_queue::hub(&app).finish_job_if_terminal(&request.record_id, request.status);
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
pub async fn navigate_embedded_publish_browser(
    app: AppHandle,
    request: NavigateEmbeddedPublishBrowserRequest,
) -> Result<(), AppError> {
    let label = embedded_browser::embedded_label(&request.tab_id);
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };
    match request.action.as_str() {
        "back" => {
            let res = webview.eval("window.history.back()");
            res.map_err(|e| op_failed(e.to_string()))
        }
        "forward" => {
            let res = webview.eval("window.history.forward()");
            res.map_err(|e| op_failed(e.to_string()))
        }
        "reload" => webview.reload().map_err(|e| op_failed(e.to_string())),
        other => Err(bad_request(format!(
            "Unsupported browser navigation action: {other}"
        ))),
    }
}

#[tauri::command]
pub async fn fill_embedded_publish_browser(
    app: AppHandle,
    request: FillEmbeddedPublishBrowserRequest,
) -> Result<(), AppError> {
    let verified =
        assets::validate_approved_assets(&app, &request.approved_assets).map_err(bad_request)?;
    let app_clone = app.clone();
    let tab_id = request.tab_id;
    let platform_id = request.platform_id;
    let payload = request.payload;
    crate::foundation::blocking::run(move || {
        embedded_browser::fill_embedded_webview(
            &app_clone,
            &tab_id,
            platform_id,
            &payload,
            &verified,
        )
    })
    .await
    .map_err(op_failed)
}

#[tauri::command]
pub async fn close_embedded_publish_browser(
    app: AppHandle,
    tab_id: String,
) -> Result<(), AppError> {
    let label = embedded_browser::embedded_label(&tab_id);
    if let Some(webview) = app.get_webview(&label) {
        let closed = webview.close();
        closed.map_err(|e| op_failed(e.to_string()))?;
    }
    Ok(())
}
