use std::collections::{BTreeSet, HashSet};

use serde::Deserialize;
use tauri::{AppHandle, Emitter};

use super::super::chrome::cdp_runner::{
    prepare_launch_inputs, run_cdp_process, CdpLineAction, RunnerStdinMode,
};
use super::super::contracts::{PublishDeliveryChannel, PublishJobUpdate};
use super::super::queue::{
    hub::hub,
    job::{MetricsSyncTarget, QueuedMetricsSyncJob},
};
use super::super::requests::{PublishReportError, StartPublishMetricsSyncRequest};
use super::contracts::{
    CollectedRecordMetricsItem, PublishMetricsPlatformOutcome, PublishMetricsSyncPhase,
    PublishMetricsSyncUpdate,
};
use super::repository::persist_collected_metrics;
use super::targets::select_sync_targets;
use crate::{
    foundation::tauri_events::{PUBLISH_JOB_UPDATED, PUBLISH_METRICS_SYNC_UPDATED},
    spaces::db,
};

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

pub(crate) fn filter_items_to_targets(
    items: Vec<CollectedRecordMetricsItem>,
    allowed_record_ids: &HashSet<String>,
) -> Vec<CollectedRecordMetricsItem> {
    items
        .into_iter()
        .filter(|item| allowed_record_ids.contains(&item.record_id))
        .collect()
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
    Ok(dispatch_metrics_sync_targets(
        app,
        targets,
        request.delivery_channel,
        now,
        false,
    ))
}

pub(crate) async fn start_metrics_sync_for_spaces(
    app: &AppHandle,
    allowed_spaces: Option<&BTreeSet<String>>,
    delivery_channel: PublishDeliveryChannel,
) -> Result<PublishMetricsSyncUpdate, String> {
    let now = crate::foundation::clock::unix_time_millis()?;
    let pool = db::pool(app).await?;
    let mut targets = select_sync_targets(pool, None, None).await?;
    if let Some(allowed) = allowed_spaces {
        targets.retain(|target| allowed.contains(&target.space_id));
    }
    Ok(dispatch_metrics_sync_targets(
        app,
        targets,
        delivery_channel,
        now,
        false,
    ))
}

pub(crate) fn dispatch_metrics_sync_targets(
    app: &AppHandle,
    targets: Vec<MetricsSyncTarget>,
    delivery_channel: PublishDeliveryChannel,
    now: i64,
    silent: bool,
) -> PublishMetricsSyncUpdate {
    let sync_id = format!("msync-{}", uuid::Uuid::new_v4().simple());
    if targets.is_empty() {
        return PublishMetricsSyncUpdate {
            sync_id,
            phase: PublishMetricsSyncPhase::Completed,
            target_count: 0,
            updated_count: 0,
            backfilled_url_count: 0,
            step_message: None,
            platform_outcomes: Vec::new(),
            error_message: None,
            updated_at: now,
        };
    }

    let target_count = targets.len() as u32;
    let job = QueuedMetricsSyncJob {
        kind: "metrics_sync",
        sync_id: sync_id.clone(),
        targets,
        created_at: now,
        silent,
    };
    let enqueue_for_extension = delivery_channel == PublishDeliveryChannel::BrowserExtension;
    let queued = hub(app).register_metrics_job(job, enqueue_for_extension);
    if delivery_channel == PublishDeliveryChannel::ManagedChromeCdp {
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
    if !silent {
        let _ = app.emit(PUBLISH_METRICS_SYNC_UPDATED, &update);
    }
    update
}

pub(crate) async fn apply_metrics_sync_report(
    app: &AppHandle,
    sync_id: &str,
    report: MetricsSyncReport,
) -> Result<PublishMetricsSyncUpdate, PublishReportError> {
    let dispatch_hub = hub(app);
    let scope = dispatch_hub.metrics_job_scope(sync_id).ok_or_else(|| {
        PublishReportError::NotFound("Active metrics sync job not found".to_owned())
    })?;
    let is_done = matches!(
        report.phase,
        PublishMetricsSyncPhase::Completed | PublishMetricsSyncPhase::Failed
    );
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let scoped_items = filter_items_to_targets(report.items, &scope.target_record_ids);
    let persist_result = match db::pool(app).await {
        Ok(pool) => persist_collected_metrics(pool, &scoped_items, now).await,
        Err(err) => Err(err),
    };
    if is_done {
        dispatch_hub.finish_metrics_job(sync_id);
    }
    let persist = persist_result.map_err(PublishReportError::Internal)?;

    for changed in persist.changed_records {
        dispatch_hub.update_job_state(&changed.record_id, changed.status, now);
        let _ = app.emit(
            PUBLISH_JOB_UPDATED,
            PublishJobUpdate {
                record_id: changed.record_id,
                space_id: changed.space_id,
                platform_id: changed.platform_id,
                delivery_channel: changed.delivery_channel,
                status: changed.status,
                failure_category: None,
                diagnostics: Vec::new(),
                screenshot_path: None,
                step_message: None,
                external_url: changed.external_url,
                error_message: None,
                updated_at: changed.updated_at,
            },
        );
    }

    let update = PublishMetricsSyncUpdate {
        sync_id: sync_id.to_owned(),
        phase: report.phase,
        target_count: scope.target_count,
        updated_count: persist.updated_records,
        backfilled_url_count: persist.backfilled_urls,
        step_message: report.step_message,
        platform_outcomes: report.platform_outcomes,
        error_message: report.error_message,
        updated_at: now,
    };
    if !scope.silent {
        let _ = app.emit(PUBLISH_METRICS_SYNC_UPDATED, &update);
    }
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
