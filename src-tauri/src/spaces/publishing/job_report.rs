use serde::Deserialize;
use tauri::{AppHandle, Emitter};

use super::{
    assets::save_verification_screenshot,
    contracts::{
        PublishDeliveryChannel, PublishDispatchStatus, PublishFailureCategory,
        PublishFieldDiagnostic, PublishJobUpdate,
    },
    dispatch_queue::hub,
    repository,
};
use crate::{foundation::tauri_events::PUBLISH_JOB_UPDATED, spaces::db};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PublishReportError {
    NotFound(String),
    Internal(String),
}

impl PublishReportError {
    pub(crate) fn message(&self) -> &str {
        match self {
            Self::NotFound(msg) | Self::Internal(msg) => msg,
        }
    }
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

pub(crate) async fn apply_job_report(
    app: &AppHandle,
    record_id: &str,
    channel: PublishDeliveryChannel,
    report: PublishJobReport,
) -> Result<PublishJobUpdate, PublishReportError> {
    let dispatch_hub = hub(app);
    let job = dispatch_hub
        .get_job(record_id)
        .ok_or_else(|| PublishReportError::NotFound("Active publish job not found".to_owned()))?;
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let screenshot_path = match report.screenshot_base64 {
        Some(b64) => {
            let app_handle = app.clone();
            let rec_id = record_id.to_owned();
            crate::foundation::blocking::run(move || {
                save_verification_screenshot(&app_handle, &rec_id, &b64)
            })
            .await
            .ok()
        }
        None => None,
    };
    let pool = db::pool(app).await.map_err(PublishReportError::Internal)?;
    let updated = repository::update_report(
        pool,
        &job.space_id,
        record_id,
        repository::PublishReportUpdate {
            status: report.status,
            failure_category: report.failure_category,
            diagnostics: &report.diagnostics,
            screenshot_path: screenshot_path.as_deref(),
            external_url: report.external_url.as_deref(),
            error_message: report.error_message.as_deref(),
            now,
        },
    )
    .await
    .map_err(PublishReportError::Internal)?;
    dispatch_hub.update_job_state(record_id, report.status, now);

    let event = PublishJobUpdate {
        record_id: updated.id,
        space_id: updated.space_id,
        platform_id: updated.platform_id,
        delivery_channel: channel,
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
