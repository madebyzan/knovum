use tauri::AppHandle;

use super::{
    contracts::{PublishCompanionSnapshot, PublishRecord, PublishSourceNode},
    metrics::{
        contracts::{NodePublishSummary, PublishMetricsDailyPoint},
        node_summaries, series,
    },
    queue::hub,
    records::repository,
    requests::{
        CollectPublishSourcesRequest, ListNodePublishSummariesRequest,
        ListPublishMetricsSeriesRequest, ListPublishRecordsRequest,
    },
    sources::bundle,
};
use crate::{
    foundation::app_error::{AppError, AppErrorCode},
    spaces::db,
};

fn op_failed(message: impl Into<String>) -> AppError {
    AppError::new(AppErrorCode::OperationFailed, message.into())
}

#[tauri::command]
pub async fn collect_publish_sources(
    app: AppHandle,
    request: CollectPublishSourcesRequest,
) -> Result<Vec<PublishSourceNode>, AppError> {
    bundle::collect(&app, &request.space_id, &request.node_ids)
        .await
        .map_err(op_failed)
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
pub async fn list_publish_metrics_series(
    app: AppHandle,
    request: ListPublishMetricsSeriesRequest,
) -> Result<Vec<PublishMetricsDailyPoint>, AppError> {
    let now = crate::foundation::clock::unix_time_millis().map_err(op_failed)?;
    let pool = db::pool(&app).await.map_err(op_failed)?;
    series::list_daily_series(pool, request.space_id.as_deref(), request.days, now)
        .await
        .map_err(op_failed)
}

#[tauri::command]
pub async fn get_publish_companion_status(
    app: AppHandle,
) -> Result<PublishCompanionSnapshot, AppError> {
    let now = crate::foundation::clock::unix_time_millis().map_err(op_failed)?;
    crate::foundation::blocking::run(move || Ok::<_, String>(hub::hub(&app).snapshot(now)))
        .await
        .map_err(op_failed)
}
