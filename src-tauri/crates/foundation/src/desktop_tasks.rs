#[derive(Clone, Debug, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DesktopTask {
    pub id: String,
    pub state: DesktopTaskState,
    pub progress: Option<u8>,
    pub started_at: i64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase")]
pub enum DesktopTaskState {
    Queued,
    Running,
    Attention,
    Succeeded,
    Failed,
    Cancelled,
}

impl DesktopTaskState {
    pub fn active(self) -> bool {
        matches!(self, Self::Queued | Self::Running | Self::Attention)
    }
}
