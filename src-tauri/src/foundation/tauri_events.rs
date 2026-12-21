//! Authoritative Tauri event identifiers shared by Rust emitters and generated TS bindings.

pub const COMMANDS_RUN: &str = "knovum://commands/run";
pub const ENRICHMENT_UPDATED: &str = "knovum://enrichment/updated";
pub const ENRICHMENT_FAILED: &str = "knovum://enrichment/failed";
pub const DICTATION_STATE: &str = "knovum://dictation/state";
pub const APP_EXIT_REQUESTED: &str = "knovum://app/exit-requested";
pub const UPDATER_STATE: &str = "knovum://updater/state";
pub const SPACES_EXTERNAL_CHANGED: &str = "knovum://spaces/external-changed";
pub const LOCAL_GATEWAY_CHANGED: &str = "knovum://local-gateway/changed";
pub const QUICK_CAPTURE_OPENED: &str = "knovum://quick-capture/opened";
pub const QUICK_CAPTURE_NAVIGATE: &str = "knovum://quick-capture/navigate";
pub const DESKTOP_TASK_NOTIFICATION_ACTIVATED: &str =
    "knovum://desktop/task-notification-activated";
pub const DESKTOP_TASK_NOTIFICATION_IN_APP: &str = "knovum://desktop/task-notification-in-app";
