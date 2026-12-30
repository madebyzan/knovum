use std::collections::{HashMap, HashSet, VecDeque};

use serde::Serialize;

use super::super::contracts::{PublishAssetKind, PublishDispatchPayload, StagedPublishAsset};
use super::super::platform::SocialPlatformId;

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

pub(crate) struct RegisterJobInput<'a> {
    pub(crate) record_id: String,
    pub(crate) space_id: String,
    pub(crate) platform_id: SocialPlatformId,
    pub(crate) payload: PublishDispatchPayload,
    pub(crate) approved_assets: &'a [StagedPublishAsset],
    pub(crate) created_at: i64,
    pub(crate) enqueue_for_extension: bool,
}

pub(crate) struct MetricsJobScope {
    pub target_count: u32,
    pub target_record_ids: HashSet<String>,
    pub silent: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MetricsSyncTarget {
    pub record_id: String,
    pub space_id: String,
    pub platform_id: SocialPlatformId,
    pub title: String,
    pub external_url: Option<String>,
    pub status: String,
    pub created_at: i64,
    pub scheduled_at: Option<i64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QueuedMetricsSyncJob {
    pub kind: &'static str,
    pub sync_id: String,
    pub targets: Vec<MetricsSyncTarget>,
    pub created_at: i64,
    #[serde(skip_serializing)]
    pub silent: bool,
}

pub(crate) fn drain_matching<T>(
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

pub(crate) fn build_job_assets(
    approved: &[StagedPublishAsset],
) -> (
    HashMap<String, (String, String)>,
    Vec<PublishJobAssetDescriptor>,
) {
    let mut asset_paths = HashMap::with_capacity(approved.len());
    let mut assets = Vec::with_capacity(approved.len());
    for a in approved {
        asset_paths.insert(
            a.asset_id.clone(),
            (a.asset_path.clone(), a.mime_type.clone()),
        );
        assets.push(PublishJobAssetDescriptor {
            asset_id: a.asset_id.clone(),
            file_name: a.file_name.clone(),
            mime_type: a.mime_type.clone(),
            kind: a.kind,
            local_path: a.asset_path.clone(),
            width: a.width,
            height: a.height,
            byte_size: a.byte_size,
        });
    }
    (asset_paths, assets)
}
