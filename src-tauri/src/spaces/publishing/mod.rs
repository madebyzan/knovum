pub(crate) mod assets;
pub(crate) mod commands;
pub(crate) mod contracts;
pub(crate) mod dispatch_queue;
pub(crate) mod embedded_browser;
mod markdown_assets;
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
