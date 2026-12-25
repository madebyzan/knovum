use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

use super::{
    assets::save_verification_screenshot,
    contracts::{
        PublishAssetKind, PublishCompanionSnapshot, PublishDeliveryChannel, PublishDispatchPayload,
        PublishDispatchStatus, PublishFailureCategory, PublishFieldDiagnostic, PublishJobUpdate,
        StagedPublishAsset,
    },
    managed_chrome::detect_chrome_binary,
    metrics_sync::QueuedMetricsSyncJob,
    platform::SocialPlatformId,
    repository,
};
use crate::{foundation::tauri_events::PUBLISH_JOB_UPDATED, spaces::db};

const COMPANION_STALE_MS: i64 = 45_000;
const DOUBLE_CLICK_DEBOUNCE_MS: i64 = 3_000;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QueuedPublishJob {
    pub record_id: String,
    pub space_id: String,
    pub platform_id: SocialPlatformId,
    pub compose_url: String,
    pub payload: PublishDispatchPayload,
    pub assets: Vec<PublishJobAssetDescriptor>,
    pub created_at: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PublishJobAssetDescriptor {
    pub asset_id: String,
    pub file_name: String,
    pub mime_type: String,
    pub kind: PublishAssetKind,
    pub local_path: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub byte_size: u64,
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

pub(crate) struct RegisterJobInput<'a> {
    pub(crate) record_id: String,
    pub(crate) space_id: String,
    pub(crate) platform_id: SocialPlatformId,
    pub(crate) payload: PublishDispatchPayload,
    pub(crate) approved_assets: &'a [StagedPublishAsset],
    pub(crate) created_at: i64,
    pub(crate) enqueue_for_extension: bool,
}

struct StoredPublishJob {
    job: QueuedPublishJob,
    asset_paths: HashMap<String, (String, String)>,
    status: PublishDispatchStatus,
    updated_at: i64,
}

#[derive(Default)]
struct HubInner {
    pending_ids: VecDeque<String>,
    jobs: HashMap<String, StoredPublishJob>,
    pending_metrics_ids: VecDeque<String>,
    metrics_jobs: HashMap<String, QueuedMetricsSyncJob>,
    last_heartbeat_at: Option<i64>,
    active_client_name: Option<String>,
    extension_version: Option<String>,
}

#[derive(Clone, Default)]
pub(crate) struct PublishDispatchHub {
    inner: Arc<Mutex<HubInner>>,
    notify: Arc<Notify>,
}

impl PublishDispatchHub {
    fn lock(&self) -> MutexGuard<'_, HubInner> {
        self.inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// Guards against accidental double-clicks (< 3s). Any older in-progress job for the same
    /// `(space, platform)` is superseded and returned so the caller can mark it cancelled in SQLite.
    pub(crate) fn supersede_or_reject_active(
        &self,
        space_id: &str,
        platform_id: SocialPlatformId,
        now: i64,
    ) -> Result<Vec<String>, String> {
        let mut guard = self.lock();
        let active_ids: Vec<String> = guard
            .jobs
            .values()
            .filter(|s| {
                s.job.space_id == space_id
                    && s.job.platform_id == platform_id
                    && s.status.is_active_lock()
            })
            .map(|s| {
                if now.saturating_sub(s.updated_at) < DOUBLE_CLICK_DEBOUNCE_MS {
                    Err(format!(
                        "A publish job for {} was just started; please wait a moment",
                        platform_id.as_str()
                    ))
                } else {
                    Ok(s.job.record_id.clone())
                }
            })
            .collect::<Result<_, _>>()?;
        for id in &active_ids {
            guard.jobs.remove(id);
            guard.pending_ids.retain(|pending| pending != id);
        }
        Ok(active_ids)
    }

    pub(crate) fn register_job(&self, input: RegisterJobInput<'_>) -> QueuedPublishJob {
        let has_video = input
            .approved_assets
            .iter()
            .any(|a| a.kind == PublishAssetKind::Video || a.mime_type.starts_with("video/"));
        let compose_url = input
            .platform_id
            .compose_url(input.payload.subreddit.as_deref(), has_video);
        let mut asset_paths = HashMap::with_capacity(input.approved_assets.len());
        let mut assets = Vec::with_capacity(input.approved_assets.len());
        for asset in input.approved_assets {
            asset_paths.insert(
                asset.asset_id.clone(),
                (asset.asset_path.clone(), asset.mime_type.clone()),
            );
            assets.push(PublishJobAssetDescriptor {
                asset_id: asset.asset_id.clone(),
                file_name: asset.file_name.clone(),
                mime_type: asset.mime_type.clone(),
                kind: asset.kind,
                local_path: asset.asset_path.clone(),
                width: asset.width,
                height: asset.height,
                byte_size: asset.byte_size,
            });
        }
        let job = QueuedPublishJob {
            record_id: input.record_id.clone(),
            space_id: input.space_id,
            platform_id: input.platform_id,
            compose_url,
            payload: input.payload,
            assets,
            created_at: input.created_at,
        };
        let mut guard = self.lock();
        guard.jobs.insert(
            input.record_id.clone(),
            StoredPublishJob {
                job: job.clone(),
                asset_paths,
                status: PublishDispatchStatus::Queued,
                updated_at: input.created_at,
            },
        );
        if input.enqueue_for_extension {
            guard.pending_ids.push_back(input.record_id);
        }
        drop(guard);
        if input.enqueue_for_extension {
            self.notify.notify_waiters();
        }
        job
    }

    pub(crate) fn register_metrics_job(
        &self,
        job: QueuedMetricsSyncJob,
        enqueue_for_extension: bool,
    ) -> QueuedMetricsSyncJob {
        let mut guard = self.lock();
        guard.metrics_jobs.insert(job.sync_id.clone(), job.clone());
        if enqueue_for_extension {
            guard.pending_metrics_ids.push_back(job.sync_id.clone());
        }
        drop(guard);
        if enqueue_for_extension {
            self.notify.notify_waiters();
        }
        job
    }

    pub(crate) fn get_metrics_job_target_count(&self, sync_id: &str) -> Option<u32> {
        self.lock()
            .metrics_jobs
            .get(sync_id)
            .map(|j| j.targets.len() as u32)
    }

    pub(crate) fn finish_metrics_job(&self, sync_id: &str) {
        let mut guard = self.lock();
        guard.metrics_jobs.remove(sync_id);
        guard.pending_metrics_ids.retain(|id| id != sync_id);
    }

    pub(crate) fn claim_pending_all(&self) -> (Vec<QueuedPublishJob>, Vec<QueuedMetricsSyncJob>) {
        let mut guard = self.lock();
        let publish_ids: Vec<String> = guard.pending_ids.drain(..).collect();
        let metrics_ids: Vec<String> = guard.pending_metrics_ids.drain(..).collect();
        let claimed_publish = publish_ids
            .iter()
            .filter_map(|id| guard.jobs.get(id).map(|s| s.job.clone()))
            .collect();
        let claimed_metrics = metrics_ids
            .iter()
            .filter_map(|id| guard.metrics_jobs.get(id).cloned())
            .collect();
        (claimed_publish, claimed_metrics)
    }

    pub(crate) async fn wait_for_pending(
        &self,
        wait_ms: u64,
    ) -> (Vec<QueuedPublishJob>, Vec<QueuedMetricsSyncJob>) {
        let initial = self.claim_pending_all();
        if !initial.0.is_empty() || !initial.1.is_empty() || wait_ms == 0 {
            return initial;
        }
        let bounded = wait_ms.min(25_000);
        let _ = tokio::time::timeout(Duration::from_millis(bounded), self.notify.notified()).await;
        self.claim_pending_all()
    }

    pub(crate) fn get_job(&self, record_id: &str) -> Option<QueuedPublishJob> {
        self.lock().jobs.get(record_id).map(|s| s.job.clone())
    }

    pub(crate) fn is_job_active(&self, record_id: &str) -> bool {
        self.lock()
            .jobs
            .get(record_id)
            .is_some_and(|s| !s.status.is_terminal())
    }

    pub(crate) fn resolve_job_asset(
        &self,
        record_id: &str,
        asset_id: &str,
    ) -> Option<(String, String)> {
        self.lock()
            .jobs
            .get(record_id)
            .and_then(|s| s.asset_paths.get(asset_id))
            .cloned()
    }

    pub(crate) fn record_heartbeat(&self, client_name: &str, ext_ver: Option<&str>, now: i64) {
        let mut guard = self.lock();
        guard.last_heartbeat_at = Some(now);
        guard.active_client_name = Some(client_name.to_owned());
        if let Some(ver) = ext_ver.map(str::trim).filter(|v| !v.is_empty()) {
            guard.extension_version = Some(ver.to_owned());
        }
    }

    pub(crate) fn snapshot(&self, now: i64) -> PublishCompanionSnapshot {
        let guard = self.lock();
        let connected = guard
            .last_heartbeat_at
            .is_some_and(|seen| now.saturating_sub(seen) <= COMPANION_STALE_MS);
        let chrome_path = detect_chrome_binary().map(|p| p.to_string_lossy().into_owned());
        PublishCompanionSnapshot {
            connected,
            last_heartbeat_at: guard.last_heartbeat_at,
            active_client_name: connected
                .then(|| guard.active_client_name.clone())
                .flatten(),
            extension_version: guard.extension_version.clone(),
            pending_job_count: guard.pending_ids.len() as u32,
            managed_chrome_available: chrome_path.is_some(),
            managed_chrome_path: chrome_path,
        }
    }

    pub(crate) fn update_job_state(
        &self,
        record_id: &str,
        status: PublishDispatchStatus,
        now: i64,
    ) {
        let mut guard = self.lock();
        if status.is_terminal() {
            guard.jobs.remove(record_id);
        } else if let Some(stored) = guard.jobs.get_mut(record_id) {
            stored.status = status;
            stored.updated_at = now;
        }
    }
}

pub(crate) fn hub(app: &AppHandle) -> PublishDispatchHub {
    app.state::<PublishDispatchHub>().inner().clone()
}

pub(crate) async fn apply_job_report(
    app: &AppHandle,
    record_id: &str,
    channel: PublishDeliveryChannel,
    report: PublishJobReport,
) -> Result<PublishJobUpdate, String> {
    let dispatch_hub = hub(app);
    let job = dispatch_hub
        .get_job(record_id)
        .ok_or_else(|| "Active publish job not found".to_owned())?;
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let screenshot_path = report
        .screenshot_base64
        .as_deref()
        .and_then(|b64| save_verification_screenshot(app, record_id, b64).ok());
    let pool = db::pool(app).await?;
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
    .await?;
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
