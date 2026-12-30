use serde::Deserialize;
use tauri::{AppHandle, Emitter};

use super::super::contracts::{
    PublishDeliveryChannel, PublishDispatchStatus, PublishFailureCategory, PublishFieldDiagnostic,
    PublishJobUpdate,
};
use super::super::media::assets::save_verification_screenshot;
use super::super::queue::hub::hub;
use super::super::records::repository;
use super::super::requests::PublishReportError;
use crate::{foundation::tauri_events::PUBLISH_JOB_UPDATED, spaces::db};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ResolvedJobContext {
    pub space_id: String,
    pub historical: Option<(PublishDeliveryChannel, PublishDispatchStatus)>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PublishJobReport {
    pub status: PublishDispatchStatus,
    #[serde(default)]
    pub failure_category: Option<PublishFailureCategory>,
    #[serde(default)]
    pub diagnostics: Vec<PublishFieldDiagnostic>,
    #[serde(default)]
    pub screenshot_base64: Option<String>,
    pub step_message: Option<String>,
    pub external_url: Option<String>,
    pub error_message: Option<String>,
}

pub(crate) fn validate_historical_report(
    record_channel: PublishDeliveryChannel,
    report_channel: PublishDeliveryChannel,
    current_status: PublishDispatchStatus,
    next_status: PublishDispatchStatus,
    has_external_url: bool,
) -> Result<(), PublishReportError> {
    if record_channel != report_channel {
        return Err(PublishReportError::Forbidden(
            "Delivery channel does not match publish record".to_owned(),
        ));
    }
    match current_status {
        PublishDispatchStatus::Cancelled | PublishDispatchStatus::Failed => {
            Err(PublishReportError::Conflict(
                "Cannot overwrite a cancelled or failed publish record".to_owned(),
            ))
        }
        PublishDispatchStatus::Published => {
            if next_status == PublishDispatchStatus::Published && has_external_url {
                Ok(())
            } else {
                Err(PublishReportError::Conflict(
                    "Published records only accept external URL backfill".to_owned(),
                ))
            }
        }
        _ => {
            if matches!(
                next_status,
                PublishDispatchStatus::Published | PublishDispatchStatus::Scheduled
            ) {
                Ok(())
            } else {
                Err(PublishReportError::Conflict(
                    "Inactive publish records only accept promotion to published or scheduled"
                        .to_owned(),
                ))
            }
        }
    }
}

pub(crate) async fn resolve_job_context(
    app: &AppHandle,
    record_id: &str,
) -> Result<Option<ResolvedJobContext>, String> {
    if let Some(job) = hub(app).job(record_id) {
        return Ok(Some(ResolvedJobContext {
            space_id: job.space_id,
            historical: None,
        }));
    }
    let pool = db::pool(app).await?;
    Ok(repository::find_record_report_context(pool, record_id)
        .await?
        .map(|(space_id, delivery_channel, status)| ResolvedJobContext {
            space_id,
            historical: Some((delivery_channel, status)),
        }))
}

pub(crate) async fn apply_job_report(
    app: &AppHandle,
    record_id: &str,
    channel: PublishDeliveryChannel,
    report: PublishJobReport,
) -> Result<PublishJobUpdate, PublishReportError> {
    let context = resolve_job_context(app, record_id)
        .await
        .map_err(PublishReportError::Internal)?
        .ok_or_else(|| PublishReportError::NotFound("Active publish job not found".to_owned()))?;
    apply_job_report_with_context(app, record_id, context, channel, report).await
}

pub(crate) async fn apply_job_report_with_context(
    app: &AppHandle,
    record_id: &str,
    context: ResolvedJobContext,
    channel: PublishDeliveryChannel,
    report: PublishJobReport,
) -> Result<PublishJobUpdate, PublishReportError> {
    let normalized_url =
        super::super::requests::validate_external_url(report.external_url.as_deref())
            .map_err(PublishReportError::Invalid)?;
    if let Some((record_channel, current_status)) = context.historical {
        validate_historical_report(
            record_channel,
            channel,
            current_status,
            report.status,
            normalized_url.is_some(),
        )?;
    }

    let dispatch_hub = hub(app);
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let screenshot_path = match report.screenshot_base64 {
        Some(b64) => {
            let app_handle = app.clone();
            let rec_id = record_id.to_owned();
            match crate::foundation::blocking::run(move || {
                save_verification_screenshot(&app_handle, &rec_id, &b64)
            })
            .await
            {
                Ok(path) => Some(path),
                Err(error) => {
                    log::warn!(
                        "Could not save publish verification screenshot for {record_id}: {error}"
                    );
                    None
                }
            }
        }
        None => None,
    };
    let pool = db::pool(app).await.map_err(PublishReportError::Internal)?;
    let updated = repository::update_report(
        pool,
        &context.space_id,
        record_id,
        repository::PublishReportUpdate {
            status: report.status,
            failure_category: report.failure_category,
            diagnostics: &report.diagnostics,
            screenshot_path: screenshot_path.as_deref(),
            external_url: normalized_url.as_deref(),
            error_message: report.error_message.as_deref(),
            now,
        },
    )
    .await
    .map_err(PublishReportError::Internal)?;
    dispatch_hub.update_job_state(record_id, report.status, now);

    let needs_background_watch = matches!(
        updated.status,
        PublishDispatchStatus::ReadyToPublish
            | PublishDispatchStatus::PartialFilled
            | PublishDispatchStatus::Scheduled
    ) || (updated.status == PublishDispatchStatus::Published
        && updated.platform_id.supports_external_url()
        && updated
            .external_url
            .as_deref()
            .is_none_or(|url| url.trim().is_empty()));
    if needs_background_watch {
        super::awaiting_watcher::notify_activity(app);
    }

    let event = PublishJobUpdate {
        record_id: updated.id,
        space_id: updated.space_id,
        platform_id: updated.platform_id,
        delivery_channel: updated.delivery_channel,
        status: updated.status,
        failure_category: updated.failure_category,
        diagnostics: updated.diagnostics,
        screenshot_path: updated.screenshot_path,
        step_message: report.step_message,
        external_url: updated.external_url,
        error_message: updated.error_message,
        updated_at: updated.updated_at,
    };
    let _ = app.emit(PUBLISH_JOB_UPDATED, &event);
    Ok(event)
}
