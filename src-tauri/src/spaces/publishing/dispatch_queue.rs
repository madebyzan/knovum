use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

use super::{
    contracts::{
        PublishCompanionSnapshot, PublishDeliveryChannel, PublishDispatchPayload,
        PublishDispatchStatus, PublishJobUpdate, SocialPlatformId, StagedPublishAsset,
    },
    repository,
};
use crate::{foundation::tauri_events::PUBLISH_JOB_UPDATED, spaces::db};

const COMPANION_STALE_MS: i64 = 45_000;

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
    pub local_path: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub byte_size: u64,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PublishJobReport {
    pub status: PublishDispatchStatus,
    pub step_message: Option<String>,
    pub external_url: Option<String>,
    pub error_message: Option<String>,
}

struct StoredPublishJob {
    job: QueuedPublishJob,
    asset_paths: HashMap<String, (String, String)>,
}

#[derive(Default)]
struct HubInner {
    pending_ids: VecDeque<String>,
    jobs: HashMap<String, StoredPublishJob>,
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
    pub(crate) fn enqueue(
        &self,
        record_id: String,
        space_id: String,
        platform_id: SocialPlatformId,
        payload: PublishDispatchPayload,
        approved_assets: &[StagedPublishAsset],
        created_at: i64,
    ) -> QueuedPublishJob {
        let compose_url = platform_id.compose_url(payload.subreddit.as_deref());
        let mut asset_paths = HashMap::with_capacity(approved_assets.len());
        let mut assets = Vec::with_capacity(approved_assets.len());
        for asset in approved_assets {
            asset_paths.insert(
                asset.asset_id.clone(),
                (asset.asset_path.clone(), asset.mime_type.clone()),
            );
            assets.push(PublishJobAssetDescriptor {
                asset_id: asset.asset_id.clone(),
                file_name: asset.file_name.clone(),
                mime_type: asset.mime_type.clone(),
                local_path: asset.asset_path.clone(),
                width: asset.width,
                height: asset.height,
                byte_size: asset.byte_size,
            });
        }
        let job = QueuedPublishJob {
            record_id: record_id.clone(),
            space_id,
            platform_id,
            compose_url,
            payload,
            assets,
            created_at,
        };
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        guard.jobs.insert(
            record_id.clone(),
            StoredPublishJob {
                job: job.clone(),
                asset_paths,
            },
        );
        guard.pending_ids.push_back(record_id);
        drop(guard);
        self.notify.notify_waiters();
        job
    }

    pub(crate) fn claim_pending(&self) -> Vec<QueuedPublishJob> {
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut claimed = Vec::new();
        while let Some(id) = guard.pending_ids.pop_front() {
            if let Some(stored) = guard.jobs.get(&id) {
                claimed.push(stored.job.clone());
            }
        }
        claimed
    }

    pub(crate) async fn wait_for_pending(&self, wait_ms: u64) -> Vec<QueuedPublishJob> {
        let initial = self.claim_pending();
        if !initial.is_empty() || wait_ms == 0 {
            return initial;
        }
        let bounded = wait_ms.min(25_000);
        let notified = self.notify.notified();
        let _ = tokio::time::timeout(Duration::from_millis(bounded), notified).await;
        self.claim_pending()
    }

    pub(crate) fn get_job(&self, record_id: &str) -> Option<QueuedPublishJob> {
        let guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        guard.jobs.get(record_id).map(|stored| stored.job.clone())
    }

    pub(crate) fn resolve_job_asset(
        &self,
        record_id: &str,
        asset_id: &str,
    ) -> Option<(String, String)> {
        let guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        guard
            .jobs
            .get(record_id)
            .and_then(|stored| stored.asset_paths.get(asset_id))
            .cloned()
    }

    pub(crate) fn record_heartbeat(
        &self,
        client_name: &str,
        extension_version: Option<&str>,
        now: i64,
    ) {
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        guard.last_heartbeat_at = Some(now);
        guard.active_client_name = Some(client_name.to_owned());
        if let Some(ver) = extension_version.map(str::trim).filter(|v| !v.is_empty()) {
            guard.extension_version = Some(ver.to_owned());
        }
    }

    pub(crate) fn snapshot(&self, now: i64) -> PublishCompanionSnapshot {
        let guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let connected = guard
            .last_heartbeat_at
            .is_some_and(|seen| now.saturating_sub(seen) <= COMPANION_STALE_MS);
        PublishCompanionSnapshot {
            connected,
            last_heartbeat_at: guard.last_heartbeat_at,
            active_client_name: if connected {
                guard.active_client_name.clone()
            } else {
                None
            },
            extension_version: guard.extension_version.clone(),
            pending_job_count: guard.pending_ids.len() as u32,
        }
    }

    pub(crate) fn finish_job_if_terminal(&self, record_id: &str, status: PublishDispatchStatus) {
        if matches!(
            status,
            PublishDispatchStatus::Published
                | PublishDispatchStatus::Failed
                | PublishDispatchStatus::Cancelled
        ) {
            let mut guard = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            guard.jobs.remove(record_id);
        }
    }
}

pub(crate) fn hub(app: &AppHandle) -> PublishDispatchHub {
    app.state::<PublishDispatchHub>().inner().clone()
}

pub(crate) async fn apply_job_report(
    app: &AppHandle,
    record_id: &str,
    report: PublishJobReport,
) -> Result<PublishJobUpdate, String> {
    let dispatch_hub = hub(app);
    let job = dispatch_hub
        .get_job(record_id)
        .ok_or_else(|| "Active publish job not found".to_owned())?;
    let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
    let pool = db::pool(app).await?;
    let updated = repository::update_status(
        pool,
        &job.space_id,
        record_id,
        report.status,
        report.external_url.as_deref(),
        report.error_message.as_deref(),
        now,
    )
    .await?;
    dispatch_hub.finish_job_if_terminal(record_id, report.status);

    let event = PublishJobUpdate {
        record_id: updated.id,
        space_id: updated.space_id,
        platform_id: updated.platform_id,
        delivery_channel: PublishDeliveryChannel::BrowserExtension,
        status: updated.status,
        step_message: report.step_message,
        external_url: updated.external_url,
        error_message: updated.error_message,
        updated_at: updated.updated_at,
    };
    let _ = app.emit(PUBLISH_JOB_UPDATED, &event);
    Ok(event)
}
