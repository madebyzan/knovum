use std::{
    collections::{BTreeSet, HashMap, VecDeque},
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use tauri::{AppHandle, Manager};
use tokio::sync::Notify;

use super::super::chrome::clipboard_bridge;
use super::super::chrome::env::detect_chrome_binary;
use super::super::contracts::{PublishAssetKind, PublishCompanionSnapshot, PublishDispatchStatus};
use super::super::platform::SocialPlatformId;
use super::job::{
    build_job_assets, drain_matching, MetricsJobScope, QueuedMetricsSyncJob, QueuedPublishJob,
    RegisterJobInput,
};

const COMPANION_STALE_MS: i64 = 45_000;
const DOUBLE_CLICK_DEBOUNCE_MS: i64 = 3_000;
pub(crate) const PUBLISH_JOB_TTL_MS: i64 = 30 * 60 * 1000;
pub(crate) const METRICS_JOB_TTL_MS: i64 = 5 * 60 * 1000;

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

fn clear_stashes<'a>(ids: impl IntoIterator<Item = &'a str>) {
    for id in ids {
        clipboard_bridge::clear_job_stash(id);
    }
}

fn evict_job(guard: &mut HubInner, record_id: &str) {
    guard.jobs.remove(record_id);
    guard.pending_ids.retain(|pending| pending != record_id);
}

fn prune_expired_jobs(guard: &mut HubInner, now: i64) -> Vec<String> {
    let mut expired = Vec::new();
    guard.jobs.retain(|id, stored| {
        let keep = now.saturating_sub(stored.updated_at) < PUBLISH_JOB_TTL_MS;
        if !keep {
            expired.push(id.clone());
        }
        keep
    });
    if !expired.is_empty() {
        guard.pending_ids.retain(|id| guard.jobs.contains_key(id));
    }
    expired
}

fn prune_expired_metrics_jobs(guard: &mut HubInner, now: i64) {
    guard
        .metrics_jobs
        .retain(|_, job| now.saturating_sub(job.created_at) < METRICS_JOB_TTL_MS);
    guard
        .pending_metrics_ids
        .retain(|id| guard.metrics_jobs.contains_key(id));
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
        let (active_ids, expired_ids) = {
            let mut guard = self.lock();
            let expired = prune_expired_jobs(&mut guard, now);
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
            (active_ids, expired)
        };
        clear_stashes(expired_ids.iter().chain(&active_ids).map(String::as_str));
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
        let expired = {
            let mut guard = self.lock();
            let expired = prune_expired_jobs(&mut guard, input.created_at);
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
            expired
        };
        clear_stashes(expired.iter().map(String::as_str));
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
        prune_expired_metrics_jobs(&mut guard, job.created_at);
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

    pub(crate) fn metrics_job_scope(&self, sync_id: &str) -> Option<MetricsJobScope> {
        self.lock()
            .metrics_jobs
            .get(sync_id)
            .map(|j| MetricsJobScope {
                target_count: j.targets.len() as u32,
                target_record_ids: j.targets.iter().map(|t| t.record_id.clone()).collect(),
                silent: j.silent,
            })
    }

    pub(crate) fn metrics_job_spaces(&self, sync_id: &str) -> Option<BTreeSet<String>> {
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
        now: i64,
    ) -> (Vec<QueuedPublishJob>, Vec<QueuedMetricsSyncJob>) {
        let (claimed_publish, claimed_metrics, expired) = {
            let mut guard = self.lock();
            let expired = prune_expired_jobs(&mut guard, now);
            prune_expired_metrics_jobs(&mut guard, now);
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
            (claimed_publish, claimed_metrics, expired)
        };
        clear_stashes(expired.iter().map(String::as_str));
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
        let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
        let initial = self.claim_pending_for(allowed_spaces, now);
        if !initial.0.is_empty() || !initial.1.is_empty() || wait_ms == 0 {
            return initial;
        }
        let _ = tokio::time::timeout(Duration::from_millis(wait_ms.min(25_000)), notified).await;
        let after = crate::foundation::clock::unix_time_millis().unwrap_or(now);
        self.claim_pending_for(allowed_spaces, after)
    }

    pub(crate) fn job(&self, record_id: &str) -> Option<QueuedPublishJob> {
        self.lock().jobs.get(record_id).map(|s| s.job.clone())
    }

    pub(crate) fn is_job_active(&self, record_id: &str) -> bool {
        self.lock()
            .jobs
            .get(record_id)
            .is_some_and(|s| !s.status.is_terminal())
    }

    pub(crate) fn has_active_publish_job(&self) -> bool {
        self.lock()
            .jobs
            .values()
            .any(|stored| stored.status.is_active_lock())
    }

    pub(crate) fn has_active_metrics_job(&self, now: i64) -> bool {
        let mut guard = self.lock();
        prune_expired_metrics_jobs(&mut guard, now);
        !guard.metrics_jobs.is_empty()
    }

    pub(crate) fn is_extension_connected(&self, now: i64) -> bool {
        self.lock()
            .last_heartbeat_at
            .is_some_and(|seen| now.saturating_sub(seen) <= COMPANION_STALE_MS)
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
        let (last_heartbeat_at, active_client_name, extension_version, pending_job_count, expired) = {
            let mut g = self.lock();
            let expired = prune_expired_jobs(&mut g, now);
            (
                g.last_heartbeat_at,
                g.active_client_name.clone(),
                g.extension_version.clone(),
                g.pending_ids.len() as u32,
                expired,
            )
        };
        clear_stashes(expired.iter().map(String::as_str));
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
