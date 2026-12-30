pub(crate) mod chrome;
pub(crate) mod commands;
pub(crate) mod contracts;
pub(crate) mod delivery;
pub(crate) mod embedded_browser;
pub(crate) mod media;
pub(crate) mod metrics;
pub(crate) mod platform;
pub(crate) mod queries;
pub(crate) mod queue;
pub(crate) mod records;
pub(crate) mod requests;
pub(crate) mod sources;

#[cfg(test)]
mod tests;

use tauri::{AppHandle, Manager};

pub(crate) fn install(app: &AppHandle) {
    app.manage(queue::hub::PublishDispatchHub::default());
    delivery::awaiting_watcher::install(app);
}
