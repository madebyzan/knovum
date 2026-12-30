use std::{collections::BTreeMap, sync::Arc, time::Duration};

use tauri::{AppHandle, Manager};
use tokio::sync::Notify;

use super::super::chrome::env::MANAGED_CHROME_PORT;
use super::super::contracts::PublishDeliveryChannel;
use super::super::metrics::sync::dispatch_metrics_sync_targets;
use super::super::metrics::targets::{next_scheduled_awaiting_at, select_awaiting_targets};
use super::super::queue::{hub::hub, job::MetricsSyncTarget};
use crate::spaces::db;

const AWAITING_WINDOW_MS: i64 = 2 * 60 * 60 * 1000;
const MAX_SCHEDULED_SLEEP_MS: i64 = 60 * 60 * 1000;
const STARTUP_SETTLE_SECS: u64 = 15;
const BACKOFF_SCHEDULE_SECS: &[u64] = &[45, 90, 180, 300];
const CDP_PROBE_TIMEOUT_MS: u64 = 200;

#[derive(Clone, Default)]
pub(crate) struct AwaitingPublishWatcher {
    notify: Arc<Notify>,
}

pub(crate) fn next_poll_delay_secs(attempt: u32) -> u64 {
    let idx = usize::try_from(attempt)
        .unwrap_or(usize::MAX)
        .min(BACKOFF_SCHEDULE_SECS.len() - 1);
    BACKOFF_SCHEDULE_SECS[idx]
}

pub(crate) fn install(app: &AppHandle) {
    let watcher = AwaitingPublishWatcher::default();
    let notify = Arc::clone(&watcher.notify);
    app.manage(watcher);
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        run_watcher_loop(app_handle, notify).await;
    });
}

pub(crate) fn notify_activity(app: &AppHandle) {
    if let Some(watcher) = app.try_state::<AwaitingPublishWatcher>() {
        watcher.notify.notify_one();
    }
}

async fn managed_chrome_cdp_listening() -> bool {
    let addr = ("127.0.0.1", MANAGED_CHROME_PORT);
    tokio::time::timeout(
        Duration::from_millis(CDP_PROBE_TIMEOUT_MS),
        tokio::net::TcpStream::connect(addr),
    )
    .await
    .is_ok_and(|res| res.is_ok())
}

async fn run_watcher_loop(app: AppHandle, notify: Arc<Notify>) {
    tokio::time::sleep(Duration::from_secs(STARTUP_SETTLE_SECS)).await;
    let mut attempt: u32 = 0;

    loop {
        let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
        let pending = load_awaiting_targets(&app, now).await;
        if pending.is_empty() {
            attempt = 0;
            if let Some(next_ts) = load_next_scheduled_at(&app, now).await {
                let wait_ms = next_ts
                    .saturating_sub(now)
                    .clamp(1_000, MAX_SCHEDULED_SLEEP_MS) as u64;
                tokio::select! {
                    _ = notify.notified() => {}
                    _ = tokio::time::sleep(Duration::from_millis(wait_ms)) => {}
                }
            } else {
                notify.notified().await;
            }
            continue;
        }

        let delay = Duration::from_secs(next_poll_delay_secs(attempt));
        if attempt == 0 {
            tokio::time::sleep(delay).await;
        } else {
            let woke_early = tokio::select! {
                _ = notify.notified() => true,
                _ = tokio::time::sleep(delay) => false,
            };
            if woke_early {
                attempt = 0;
                continue;
            }
        }

        let dispatch_now = crate::foundation::clock::unix_time_millis().unwrap_or(now);
        let dispatch_hub = hub(&app);
        if !dispatch_hub.has_active_publish_job()
            && !dispatch_hub.has_active_metrics_job(dispatch_now)
        {
            let fresh = load_awaiting_targets(&app, dispatch_now).await;
            dispatch_by_channel(&app, fresh, dispatch_now).await;
        }
        attempt = attempt.saturating_add(1);
    }
}

async fn load_awaiting_targets(
    app: &AppHandle,
    now: i64,
) -> Vec<(PublishDeliveryChannel, MetricsSyncTarget)> {
    let Ok(pool) = db::pool(app).await else {
        return Vec::new();
    };
    select_awaiting_targets(pool, now.saturating_sub(AWAITING_WINDOW_MS), now)
        .await
        .unwrap_or_default()
}

async fn load_next_scheduled_at(app: &AppHandle, now: i64) -> Option<i64> {
    let Ok(pool) = db::pool(app).await else {
        return None;
    };
    next_scheduled_awaiting_at(pool, now).await.ok().flatten()
}

async fn dispatch_by_channel(
    app: &AppHandle,
    entries: Vec<(PublishDeliveryChannel, MetricsSyncTarget)>,
    now: i64,
) {
    if entries.is_empty() {
        return;
    }
    let mut ext_targets = Vec::new();
    let mut cdp_targets = Vec::new();
    for (channel, target) in entries {
        match channel {
            PublishDeliveryChannel::BrowserExtension => ext_targets.push(target),
            PublishDeliveryChannel::ManagedChromeCdp => cdp_targets.push(target),
        }
    }

    let cdp_ready = !cdp_targets.is_empty() && managed_chrome_cdp_listening().await;
    let dispatch_now = crate::foundation::clock::unix_time_millis().unwrap_or(now);
    let dispatch_hub = hub(app);
    if dispatch_hub.has_active_publish_job() || dispatch_hub.has_active_metrics_job(dispatch_now) {
        return;
    }

    if !ext_targets.is_empty() && dispatch_hub.is_extension_connected(dispatch_now) {
        let mut by_space: BTreeMap<String, Vec<MetricsSyncTarget>> = BTreeMap::new();
        for target in ext_targets {
            by_space
                .entry(target.space_id.clone())
                .or_default()
                .push(target);
        }
        for space_targets in by_space.into_values() {
            let _ = dispatch_metrics_sync_targets(
                app,
                space_targets,
                PublishDeliveryChannel::BrowserExtension,
                dispatch_now,
                true,
            );
        }
    }

    if cdp_ready {
        let _ = dispatch_metrics_sync_targets(
            app,
            cdp_targets,
            PublishDeliveryChannel::ManagedChromeCdp,
            dispatch_now,
            true,
        );
    }
}
