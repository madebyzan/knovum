use std::{
    collections::{BTreeSet, HashMap, VecDeque},
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use tauri::{AppHandle, Manager};
use tokio::sync::Notify;

use super::{
    chrome_env::detect_chrome_binary,
    clipboard_bridge,
    contracts::{PublishAssetKind, PublishCompanionSnapshot, PublishDispatchStatus},
    metrics_contracts::QueuedMetricsSyncJob,
    platform::SocialPlatformId,
    queued_job::{build_job_assets, QueuedPublishJob, RegisterJobInput},
};

const COMPANION_STALE_MS: i64 = 45_000;
const DOUBLE_CLICK_DEBOUNCE_MS: i64 = 3_000;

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

fn evict_job(guard: &mut HubInner, record_id: &str) {
    guard.jobs.remove(record_id);
    guard.pending_ids.retain(|pending| pending != record_id);
}

fn drain_matching<T>(
    queue: &mut VecDeque<String>,
    mut try_take: impl FnMut(&str) -> Option<Option<T>>,
) -> Vec<T> {
    let mut claimed = Vec::new();
    let mut remaining = VecDeque::with_capacity(queue.len());
    while let Some(id) = queue.pop_front() {
        match try_take(&id) {
            Some(Some(item)) => claimed.push(item),
            Some(None) => remaining.push_back(id),
            None => {}
        }
    }
    *queue = remaining;
    claimed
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

    /// Guards against accidental double-clicks (< 3s). Older in-progress jobs for the same
    /// `(space, platform)` are superseded and returned so the caller can mark them cancelled.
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
            evict_job(&mut guard, id);
        }
        drop(guard);
        for id in &active_ids {
            clipboard_bridge::clear_job_stash(id);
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
        let (asset_paths, assets) = build_job_assets(input.approved_assets);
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

    pub(crate) fn get_metrics_job_spaces(&self, sync_id: &str) -> Option<BTreeSet<String>> {
        self.lock()
            .metrics_jobs
            .get(sync_id)
            .map(|j| j.targets.iter().map(|t| t.space_id.clone()).collect())
    }

    pub(crate) fn finish_metrics_job(&self, sync_id: &str) {
        let mut guard = self.lock();
        guard.metrics_jobs.remove(sync_id);
        guard.pending_metrics_ids.retain(|id| id != sync_id);
    }

    pub(crate) fn claim_pending_for(
        &self,
        allowed_spaces: Option<&BTreeSet<String>>,
    ) -> (Vec<QueuedPublishJob>, Vec<QueuedMetricsSyncJob>) {
        let mut guard = self.lock();
        let inner = &mut *guard;
        let jobs = &inner.jobs;
        let claimed_publish = drain_matching(&mut inner.pending_ids, |id| {
            let stored = jobs.get(id)?;
            Some(
                allowed_spaces
                    .is_none_or(|set| set.contains(&stored.job.space_id))
                    .then(|| stored.job.clone()),
            )
        });
        let metrics_jobs = &inner.metrics_jobs;
        let claimed_metrics = drain_matching(&mut inner.pending_metrics_ids, |id| {
            let job = metrics_jobs.get(id)?;
            let allowed = allowed_spaces
                .is_none_or(|set| job.targets.iter().all(|t| set.contains(&t.space_id)));
            Some(allowed.then(|| job.clone()))
        });
        (claimed_publish, claimed_metrics)
    }

    pub(crate) async fn wait_for_pending(
        &self,
        wait_ms: u64,
        allowed_spaces: Option<&BTreeSet<String>>,
    ) -> (Vec<QueuedPublishJob>, Vec<QueuedMetricsSyncJob>) {
        let notified = self.notify.notified();
        tokio::pin!(notified);
        notified.as_mut().enable();
        let initial = self.claim_pending_for(allowed_spaces);
        if !initial.0.is_empty() || !initial.1.is_empty() || wait_ms == 0 {
            return initial;
        }
        let _ = tokio::time::timeout(Duration::from_millis(wait_ms.min(25_000)), notified).await;
        self.claim_pending_for(allowed_spaces)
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
        let (last_heartbeat_at, active_client_name, extension_version, pending_job_count) = {
            let g = self.lock();
            (
                g.last_heartbeat_at,
                g.active_client_name.clone(),
                g.extension_version.clone(),
                g.pending_ids.len() as u32,
            )
        };
        let connected =
            last_heartbeat_at.is_some_and(|seen| now.saturating_sub(seen) <= COMPANION_STALE_MS);
        let chrome_path = detect_chrome_binary().map(|p| p.to_string_lossy().into_owned());
        PublishCompanionSnapshot {
            connected,
            last_heartbeat_at,
            active_client_name: connected.then_some(active_client_name).flatten(),
            extension_version,
            pending_job_count,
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
        if status.is_terminal() {
            self.remove_job(record_id);
        } else if let Some(stored) = self.lock().jobs.get_mut(record_id) {
            stored.status = status;
            stored.updated_at = now;
        }
    }

    pub(crate) fn remove_job(&self, record_id: &str) {
        let mut guard = self.lock();
        evict_job(&mut guard, record_id);
        drop(guard);
        clipboard_bridge::clear_job_stash(record_id);
    }
}

pub(crate) fn hub(app: &AppHandle) -> PublishDispatchHub {
    app.state::<PublishDispatchHub>().inner().clone()
}
