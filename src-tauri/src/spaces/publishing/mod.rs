pub(crate) mod assets;
pub(crate) mod clipboard_bridge;
pub(crate) mod commands;
pub(crate) mod contracts;
pub(crate) mod dispatch_queue;
pub(crate) mod embedded_browser;
pub(crate) mod managed_chrome;
mod markdown_assets;
pub(crate) mod media_prep;
pub(crate) mod metrics_contracts;
pub(crate) mod metrics_repository;
pub(crate) mod metrics_sync;
pub(crate) mod node_summaries;
pub(crate) mod platform;
pub(crate) mod repository;
pub(crate) mod requests;
pub(crate) mod source_bundle;
mod source_extract;

#[cfg(test)]
mod tests;

use tauri::{AppHandle, Manager};

pub(crate) fn install(app: &AppHandle) {
    app.manage(dispatch_queue::PublishDispatchHub::default());
}
