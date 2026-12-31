use knovum_ai::tasks::{
    completion::TaskCompletionOutput, stream::TaskStreamEvent,
    text::SocialPostGenerationCommandRequest,
};
use tauri::{ipc::Channel, AppHandle};

use super::{
    contracts::{PublishRecord, StagedPublishAsset},
    delivery::{dispatch, managed_chrome},
    media::{assets, clipboard_hosting, prep, staging},
    metrics::{contracts::PublishMetricsSyncUpdate, sync},
    queue::hub,
    records::repository,
    requests::{
        CreatePublishDispatchRequest, ExportPublishBundleRequest,
        HostPublishClipboardRequest,
        HostedPublishClipboardResult, OpenManagedChromeLoginRequest,
        PreparePublishCoverRequest, StagePublishAssetRequest,
        StagePublishMediaFileRequest, StartPublishMetricsSyncRequest,
        UpdatePublishRecordStatusRequest,
    },
};
use crate::{
    foundation::app_error::{AppError, AppErrorCode},
    spaces::db,
};

fn bad_request(message: impl Into<String>) -> AppError {
    AppError::new(AppErrorCode::InvalidArgument, message.into())
}

fn op_failed(message: impl Into<String>) -> AppError {
    AppError::new(AppErrorCode::OperationFailed, message.into())
}

#[tauri::command]
pub async fn prepare_social_post_stream(
    app: AppHandle,
    request: SocialPostGenerationCommandRequest,
    job_id: String,
    on_event: Channel<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    let authorized_image =
        staging::authorize_visual_asset(&app, request.visual_asset_path.as_deref());
    knovum_ai::commands::text::prepare_social_post_stream(
        crate::ai::runtime(&app),
        request,
        authorized_image,
        job_id,
        crate::ai::channel_sink(on_event),
    )
    .await
}

#[tauri::command]
pub async fn stage_publish_asset(
    app: AppHandle,
    request: StagePublishAssetRequest,
) -> Result<StagedPublishAsset, AppError> {
    crate::foundation::blocking::run(move || assets::stage_rendered_asset(&app, request))
        .await
        .map_err(bad_request)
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
    crate::foundation::blocking::run(move || prep::render_cover_variant(&app, &source, aspect))
        .await
        .map_err(bad_request)
}

#[tauri::command]
pub async fn create_publish_dispatch(
    app: AppHandle,
    request: CreatePublishDispatchRequest,
) -> Result<PublishRecord, AppError> {
    dispatch::create_dispatch(&app, request).await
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
    hub::hub(&app).update_job_state(&request.record_id, request.status, now);
    Ok(updated)
}

#[tauri::command]
pub async fn start_publish_metrics_sync(
    app: AppHandle,
    request: StartPublishMetricsSyncRequest,
) -> Result<PublishMetricsSyncUpdate, AppError> {
    sync::start_metrics_sync(&app, request)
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
        .map_err(op_failed)?;
    hub::hub(&app).remove_job(&record_id);
    Ok(())
}

#[tauri::command]
pub async fn export_publish_bundle(
    app: AppHandle,
    request: ExportPublishBundleRequest,
) -> Result<String, AppError> {
    crate::foundation::blocking::run(move || assets::export_bundle(&app, request))
        .await
        .map_err(op_failed)
}

#[tauri::command]
pub async fn host_publish_clipboard_payload(
    app: AppHandle,
    request: HostPublishClipboardRequest,
) -> Result<HostedPublishClipboardResult, AppError> {
    clipboard_hosting::host_clipboard_payload(&app, request).await
}

#[tauri::command]
pub async fn open_managed_chrome_login(
    app: AppHandle,
    request: OpenManagedChromeLoginRequest,
) -> Result<(), AppError> {
    let platform_id = request.platform_id;
    crate::foundation::blocking::run(move || managed_chrome::open_login_tab(&app, platform_id))
        .await
        .map_err(op_failed)
}
