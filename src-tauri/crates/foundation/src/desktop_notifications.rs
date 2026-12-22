#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase")]
pub enum DesktopNotificationPermission {
    Granted,
    Denied,
    NotDetermined,
    Unsupported,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase")]
pub enum DesktopNotificationKind {
    Info,
    Success,
    Warning,
    Error,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DesktopNotificationTarget {
    pub space_id: Option<String>,
    pub node_id: Option<String>,
    pub conversation_id: Option<String>,
    pub open_task_center: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, ts_rs::TS)]
#[ts(export_to = "core/")]
#[serde(rename_all = "camelCase")]
pub struct DesktopNotificationAlert {
    pub kind: DesktopNotificationKind,
    pub title: String,
    pub body: String,
    pub target: DesktopNotificationTarget,
}
