use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub enum ResourcePreparationStage {
    Queued,
    Downloading,
    Verifying,
    Installing,
    Ready,
}

#[derive(Clone, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ResourcePreparationProgress {
    pub stage: ResourcePreparationStage,
    pub downloaded: u64,
    pub total: Option<u64>,
    pub percent: Option<u8>,
}

#[derive(Clone, Copy, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub enum ResourcePreparationState {
    Queued,
    Preparing,
    Ready,
    Failed,
    Cancelled,
}
