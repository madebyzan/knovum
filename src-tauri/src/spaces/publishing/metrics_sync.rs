use std::{fs, process::Stdio};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, BufReader};

use super::{
    assets::staging_directory,
    contracts::PublishDeliveryChannel,
    dispatch_queue::hub,
    managed_chrome::{
        detect_chrome_binary, managed_profile_dir, resolve_cdp_runner_script, resolve_node_binary,
        MANAGED_CHROME_PORT,
    },
    metrics_contracts::{
        PublishMetricsPlatformOutcome, PublishMetricsSyncPhase, PublishMetricsSyncUpdate,
    },
    metrics_repository::{
        persist_collected_metrics, select_sync_targets, CollectedRecordMetricsItem,
        MetricsSyncTarget,
    },
    requests::StartPublishMetricsSyncRequest,
};
use crate::{foundation::tauri_events::PUBLISH_METRICS_SYNC_UPDATED, spaces::db};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QueuedMetricsSyncJob {
    pub kind: &'static str,
    pub sync_id: String,
    pub targets: Vec<MetricsSyncTarget>,
    pub created_at: i64,
}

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
) -> Result<PublishMetricsSyncUpdate, String> {
    let dispatch_hub = hub(app);
    let target_count = dispatch_hub
        .get_metrics_job_target_count(sync_id)
        .ok_or_else(|| "Active metrics sync job not found".to_owned())?;
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let pool = db::pool(app).await?;
    let persist = persist_collected_metrics(pool, &report.items, now).await?;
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
        let chrome = match detect_chrome_binary() {
            Some(c) => c,
            None => {
                fail_managed_metrics_sync(
                    &app,
                    &job.sync_id,
                    "Chrome/Edge/Brave not found for dedicated Chrome metrics sync".to_owned(),
                )
                .await;
                return;
            }
        };
        let runner = match resolve_cdp_runner_script(&app) {
            Some(r) => r,
            None => {
                fail_managed_metrics_sync(
                    &app,
                    &job.sync_id,
                    "Bundled publish-cdp-runner.mjs not found; run pnpm build:publish-extension"
                        .to_owned(),
                )
                .await;
                return;
            }
        };
        let node = match resolve_node_binary() {
            Some(n) => n,
            None => {
                fail_managed_metrics_sync(
                    &app,
                    &job.sync_id,
                    "Node.js >= 22 runtime not found for dedicated Chrome metrics sync".to_owned(),
                )
                .await;
                return;
            }
        };
        let profile = match managed_profile_dir(&app) {
            Ok(p) => p,
            Err(err) => {
                fail_managed_metrics_sync(&app, &job.sync_id, err).await;
                return;
            }
        };
        let job_file = match staging_directory(&app) {
            Ok(dir) => dir.join(format!("metrics-{}.json", job.sync_id)),
            Err(err) => {
                fail_managed_metrics_sync(&app, &job.sync_id, err).await;
                return;
            }
        };
        if let Err(err) = serde_json::to_string(&job)
            .map_err(|e| e.to_string())
            .and_then(|s| fs::write(&job_file, s).map_err(|e| e.to_string()))
        {
            fail_managed_metrics_sync(&app, &job.sync_id, err).await;
            return;
        }

        let mut child = match tokio::process::Command::new(&node)
            .arg(&runner)
            .arg(&job_file)
            .env("KNOVUM_CHROME_BIN", &chrome)
            .env("KNOVUM_CHROME_PROFILE", &profile)
            .env("KNOVUM_CDP_PORT", MANAGED_CHROME_PORT.to_string())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
        {
            Ok(child) => child,
            Err(err) => {
                let _ = fs::remove_file(&job_file);
                fail_managed_metrics_sync(&app, &job.sync_id, err.to_string()).await;
                return;
            }
        };

        let stderr_handle = child.stderr.take().map(|mut err_pipe| {
            tauri::async_runtime::spawn(async move {
                let mut buf = String::new();
                let _ = err_pipe.read_to_string(&mut buf).await;
                buf
            })
        });

        let mut saw_terminal = false;
        if let Some(stdout) = child.stdout.take() {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Ok(MetricsRunnerEvent::MetricsReport { report }) =
                    serde_json::from_str::<MetricsRunnerEvent>(&line)
                {
                    let done = matches!(
                        report.phase,
                        PublishMetricsSyncPhase::Completed | PublishMetricsSyncPhase::Failed
                    );
                    let _ = apply_metrics_sync_report(&app, &job.sync_id, report).await;
                    if done {
                        saw_terminal = true;
                    }
                }
            }
        }
        let status = child.wait().await.ok();
        let _ = fs::remove_file(&job_file);
        if !saw_terminal {
            let stderr_text = match stderr_handle {
                Some(h) => h.await.unwrap_or_default().trim().to_owned(),
                None => String::new(),
            };
            let msg = if !stderr_text.is_empty() {
                stderr_text
            } else {
                format!(
                    "Chrome metrics sync runner exited unexpectedly ({:?})",
                    status.and_then(|s| s.code())
                )
            };
            fail_managed_metrics_sync(&app, &job.sync_id, msg).await;
        }
    });
}
