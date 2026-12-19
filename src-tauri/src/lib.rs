mod agent_runtime;
mod ai;
mod app;
#[cfg(test)]
mod architecture_tests;
mod backup;
#[cfg(any(test, feature = "contract-codegen"))]
pub mod contract_codegen;
mod desktop;
mod dictation;
mod documents;
mod extensions;
mod external_agents;
mod file_inspection;
pub mod foundation;
mod images;
mod local_gateway;
mod local_resources;
mod media;
mod object_storage;
mod platform_os;
mod preferences;
mod secrets;
mod spaces;
mod sqlite;
mod voices;
mod web_capture;

pub fn run() {
    documents::generation::worker::run_if_requested();
    app::run();
}
