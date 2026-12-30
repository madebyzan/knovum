use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

use super::super::contracts::{
    PublishDeliveryChannel, PublishDispatchPayload, PublishDispatchStatus, PublishJobUpdate,
    PublishRecord, StagedPublishAsset, MAX_PUBLISH_TAGS,
};
use super::super::media::assets;
use super::super::platform::SocialPlatformId;
use super::super::queue::hub;
use super::super::queue::job::RegisterJobInput;
use super::super::records::repository;
use super::super::requests::CreatePublishDispatchRequest;
use super::managed_chrome;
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

pub(crate) async fn create_dispatch(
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
    let app_handle = app.clone();
    let approved = request.approved_assets;
    let verified_assets = crate::foundation::blocking::run(move || {
        assets::validate_approved_assets(&app_handle, &approved)
    })
    .await
    .map_err(bad_request)?;
    let now = crate::foundation::clock::unix_time_millis().map_err(op_failed)?;
    let content_hash =
        compute_content_hash(request.platform_id, &request.payload, &verified_assets);
    let dispatch_hub = hub::hub(app);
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
        content_hash,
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
    let queued = dispatch_hub.register_job(RegisterJobInput {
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
