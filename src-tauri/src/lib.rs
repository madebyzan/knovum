mod agent_runtime;
mod ai;
mod app;
#[cfg(test)]
mod architecture_tests;
mod backup;
mod cloud_account;
pub mod contract_codegen;
mod desktop;
mod dictation;
mod extensions;
mod external_agents;
pub mod foundation;
mod local_gateway;
mod local_resources;
mod object_storage;
mod platform_os;
mod preferences;
mod secrets;
mod spaces;
mod sqlite;
mod voices;
mod web_capture;

pub fn run() {
    knovum_documents::generation::worker::run_if_requested();
    app::run();
}
