//! Authoritative Tauri event identifiers shared by Rust emitters and generated TS bindings.

pub const COMMANDS_RUN: &str = "knovum://commands/run";
pub const ENRICHMENT_UPDATED: &str = "knovum://enrichment/updated";
pub const ENRICHMENT_FAILED: &str = "knovum://enrichment/failed";
pub const DICTATION_STATE: &str = "knovum://dictation/state";
pub const APP_EXIT_REQUESTED: &str = "knovum://app/exit-requested";
pub const UPDATER_STATE: &str = "knovum://updater/state";
pub const SPACES_EXTERNAL_CHANGED: &str = "knovum://spaces/external-changed";
pub const LOCAL_GATEWAY_CHANGED: &str = "knovum://local-gateway/changed";
pub const CLOUD_ACCOUNT_CHANGED: &str = "knovum://cloud-account/changed";
pub const QUICK_CAPTURE_OPENED: &str = "knovum://quick-capture/opened";
pub const QUICK_CAPTURE_NAVIGATE: &str = "knovum://quick-capture/navigate";
pub const NOTIFICATION_NAVIGATE: &str = "knovum://notifications/navigate";
pub const NOTIFICATION_ALERT: &str = "knovum://notifications/alert";
pub const AGENT_APPROVAL_REQUESTED: &str = "knovum://ai/agent-approval-requested";
pub const AGENT_APPROVAL_RESOLVED: &str = "knovum://ai/agent-approval-resolved";
pub const PUBLISH_JOB_UPDATED: &str = "knovum://spaces/publish-job-updated";
pub const PUBLISH_METRICS_SYNC_UPDATED: &str = "knovum://spaces/publish-metrics-sync-updated";
pub const EMBEDDED_PUBLISH_BROWSER_UPDATED: &str = "knovum://publishing/browser-tab-updated";
pub const EMBEDDED_PUBLISH_BROWSER_OPEN_TAB: &str = "knovum://publishing/browser-open-tab";
pub const EMBEDDED_PUBLISH_BROWSER_DOWNLOAD: &str = "knovum://publishing/browser-download";
