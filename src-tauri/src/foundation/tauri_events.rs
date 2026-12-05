//! Authoritative Tauri event identifiers shared by Rust emitters and generated TS bindings.

pub const COMMANDS_RUN: &str = "knovum://commands/run";
pub const ENRICHMENT_UPDATED: &str = "knovum://enrichment/updated";
pub const ENRICHMENT_FAILED: &str = "knovum://enrichment/failed";
pub const DICTATION_STATE: &str = "knovum://dictation/state";
pub const APP_EXIT_REQUESTED: &str = "knovum://app/exit-requested";
pub const UPDATER_STATE: &str = "knovum://updater/state";
