use serde::Deserialize;
use tauri::{AppHandle, Emitter};

use super::{
    cdp_runner::{prepare_launch_inputs, run_cdp_process, CdpLineAction, RunnerStdinMode},
    contracts::PublishDeliveryChannel,
    dispatch_queue::hub,
    job_report::PublishReportError,
    metrics_contracts::{
        PublishMetricsPlatformOutcome, PublishMetricsSyncPhase, PublishMetricsSyncUpdate,
        QueuedMetricsSyncJob,
    },
    metrics_repository::{
        persist_collected_metrics, select_sync_targets, CollectedRecordMetricsItem,
    },
    requests::StartPublishMetricsSyncRequest,
};
use crate::{foundation::tauri_events::PUBLISH_METRICS_SYNC_UPDATED, spaces::db};

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct MetricsSyncReport {
    pub phase: PublishMetricsSyncPhase,
    #[serde(default)]
    pub step_message: Option<String>,
    #[serde(default)]
    pub items: Vec<CollectedRecordMetricsItem>,
    #[serde(default)]
    pub platform_outcomes: Vec<PublishMetricsPlatformOutcome>,
    #[serde(default)]
    pub error_message: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum MetricsRunnerEvent {
    MetricsReport { report: MetricsSyncReport },
}

pub(crate) async fn start_metrics_sync(
    app: &AppHandle,
    request: StartPublishMetricsSyncRequest,
) -> Result<PublishMetricsSyncUpdate, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(app).await?;
    let targets = select_sync_targets(
        pool,
        request.space_id.as_deref(),
        request.record_ids.as_deref(),
    )
    .await?;
    let sync_id = format!("msync-{}", uuid::Uuid::new_v4().simple());
    if targets.is_empty() {
        return Ok(PublishMetricsSyncUpdate {
            sync_id,
            phase: PublishMetricsSyncPhase::Completed,
            target_count: 0,
            updated_count: 0,
            backfilled_url_count: 0,
            step_message: None,
            platform_outcomes: Vec::new(),
            error_message: None,
            updated_at: now,
        });
    }

    let target_count = targets.len() as u32;
    let job = QueuedMetricsSyncJob {
        kind: "metrics_sync",
        sync_id: sync_id.clone(),
        targets,
        created_at: now,
    };
    let enqueue_for_extension =
        request.delivery_channel == PublishDeliveryChannel::BrowserExtension;
    let queued = hub(app).register_metrics_job(job, enqueue_for_extension);
    if request.delivery_channel == PublishDeliveryChannel::ManagedChromeCdp {
        spawn_managed_metrics_sync(app.clone(), queued);
    }

    let update = PublishMetricsSyncUpdate {
        sync_id,
        phase: PublishMetricsSyncPhase::Queued,
        target_count,
        updated_count: 0,
        backfilled_url_count: 0,
        step_message: None,
        platform_outcomes: Vec::new(),
        error_message: None,
        updated_at: now,
    };
    let _ = app.emit(PUBLISH_METRICS_SYNC_UPDATED, &update);
    Ok(update)
}

pub(crate) async fn apply_metrics_sync_report(
    app: &AppHandle,
    sync_id: &str,
    report: MetricsSyncReport,
) -> Result<PublishMetricsSyncUpdate, PublishReportError> {
    let dispatch_hub = hub(app);
    let target_count = dispatch_hub
        .get_metrics_job_target_count(sync_id)
        .ok_or_else(|| {
            PublishReportError::NotFound("Active metrics sync job not found".to_owned())
        })?;
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let pool = db::pool(app).await.map_err(PublishReportError::Internal)?;
    let persist = persist_collected_metrics(pool, &report.items, now)
        .await
        .map_err(PublishReportError::Internal)?;
    let is_done = matches!(
        report.phase,
        PublishMetricsSyncPhase::Completed | PublishMetricsSyncPhase::Failed
    );
    if is_done {
        dispatch_hub.finish_metrics_job(sync_id);
    }

    let update = PublishMetricsSyncUpdate {
        sync_id: sync_id.to_owned(),
        phase: report.phase,
        target_count,
        updated_count: persist.updated_records,
        backfilled_url_count: persist.backfilled_urls,
        step_message: report.step_message,
        platform_outcomes: report.platform_outcomes,
        error_message: report.error_message,
        updated_at: now,
    };
    let _ = app.emit(PUBLISH_METRICS_SYNC_UPDATED, &update);
    Ok(update)
}

async fn fail_managed_metrics_sync(app: &AppHandle, sync_id: &str, message: String) {
    let _ = apply_metrics_sync_report(
        app,
        sync_id,
        MetricsSyncReport {
            phase: PublishMetricsSyncPhase::Failed,
            step_message: Some(message.clone()),
            items: Vec::new(),
            platform_outcomes: Vec::new(),
            error_message: Some(message),
        },
    )
    .await;
}

pub(crate) fn spawn_managed_metrics_sync(app: AppHandle, job: QueuedMetricsSyncJob) {
    tauri::async_runtime::spawn(async move {
        let sync_id = job.sync_id.clone();
        let inputs = match prepare_launch_inputs(
            &app,
            format!("metrics-{sync_id}.json"),
            job,
            "dedicated Chrome metrics sync",
        )
        .await
        {
            Ok(inputs) => inputs,
            Err(err) => {
                fail_managed_metrics_sync(&app, &sync_id, err).await;
                return;
            }
        };

        let app_ref = &app;
        let id = sync_id.as_str();
        let result = run_cdp_process(
            inputs,
            RunnerStdinMode::Null,
            "Chrome metrics sync runner",
            |line| async move {
                let Ok(MetricsRunnerEvent::MetricsReport { report }) =
                    serde_json::from_str::<MetricsRunnerEvent>(&line)
                else {
                    return CdpLineAction::Continue;
                };
                let done = matches!(
                    report.phase,
                    PublishMetricsSyncPhase::Completed | PublishMetricsSyncPhase::Failed
                );
                let _ = apply_metrics_sync_report(app_ref, id, report).await;
                if done {
                    CdpLineAction::Terminal
                } else {
                    CdpLineAction::Continue
                }
            },
        )
        .await;

        if let Err(msg) = result {
            fail_managed_metrics_sync(&app, &sync_id, msg).await;
        }
    });
}
