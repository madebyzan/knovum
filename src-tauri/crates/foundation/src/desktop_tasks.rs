#[derive(
    Clone, Copy, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize, ts_rs::TS,
)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase")]
pub enum DesktopTaskCategory {
    AgentRun,
    AudioTranscription,
    DocumentParsing,
    TextRecognition,
    VisualAnalysis,
    ModelDownload,
    DataMaintenance,
    #[default]
    BackgroundTask,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize, ts_rs::TS)]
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

#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DesktopTaskNavigation {
    pub space_id: Option<String>,
    pub node_id: Option<String>,
    pub conversation_id: Option<String>,
    pub open_task_center: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase")]
pub enum DesktopTaskNotificationKind {
    Completed,
    Failed,
    Attention,
    BatchSummary,
}

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase")]
pub struct DesktopTaskNotificationEvent {
    pub kind: DesktopTaskNotificationKind,
    pub category: DesktopTaskCategory,
    pub title: String,
    pub body: String,
    pub navigation: DesktopTaskNavigation,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase")]
pub enum NotificationPermissionStatus {
    Granted,
    Denied,
    NotDetermined,
    Unsupported,
}

#[derive(Clone, Debug, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DesktopTask {
    pub id: String,
    pub state: DesktopTaskState,
    pub progress: Option<u8>,
    pub started_at: i64,
    #[serde(default)]
    pub category: DesktopTaskCategory,
    #[serde(default)]
    pub space_id: Option<String>,
    #[serde(default)]
    pub space_title: Option<String>,
    #[serde(default)]
    pub node_id: Option<String>,
    #[serde(default)]
    pub conversation_id: Option<String>,
    #[serde(default)]
    pub batch_key: Option<String>,
}
