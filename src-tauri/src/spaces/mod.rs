pub(crate) mod action_execution;
pub(crate) mod actions;
pub(crate) mod agent_artifacts;
pub(crate) mod agent_mcp_server;
pub(crate) mod ai_policy;
pub(crate) mod assets;
pub(crate) mod authorization;
pub(crate) mod backup;
pub(crate) mod canvas_exchange;
mod canvas_view_state;
pub(crate) mod command_registry;
pub(crate) mod commands;
pub(crate) mod conversations;
pub(crate) mod db;
#[cfg(test)]
#[path = "tests/db_upgrades.rs"]
mod db_upgrades_tests;
pub(crate) mod derivation;
pub(crate) mod enrichment;
pub(crate) mod export;
pub(crate) mod external_conversations;
pub(crate) mod ingestion;
pub(crate) mod knowledge;
#[cfg(test)]
#[path = "tests/knowledge_enrichment_persistence.rs"]
mod knowledge_enrichment_persistence_tests;
#[cfg(test)]
#[path = "tests/knowledge_evidence.rs"]
mod knowledge_evidence_tests;
#[cfg(test)]
#[path = "tests/knowledge/mod.rs"]
mod knowledge_integration_tests;
#[cfg(test)]
#[path = "tests/knowledge_wikilinks.rs"]
mod knowledge_wikilinks_tests;
pub(crate) mod nodes;
pub(crate) mod package;
mod previews;
pub(crate) mod publishing;
pub(crate) mod queries;
pub(crate) mod reader_webview;
mod recovery;
mod run_control;
pub(crate) mod runs;
pub(crate) mod speech_studio;
pub(crate) mod structure;
#[cfg(test)]
pub(crate) mod test_fixtures;
pub(crate) mod voice_library;

pub(crate) use recovery::ready as await_runtime;
pub(crate) use run_control::RunControlReceipt;

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::Manager;
    tauri::plugin::Builder::new("spaces")
        .setup(|app, _api| {
            app.manage(
                conversations::tool_operations::concurrency::ToolInvocationConcurrency::default(),
            );
            publishing::install(app);
            recovery::start(app.clone());
            Ok(())
        })
        .on_event(|_app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                tauri::async_runtime::block_on(external_conversations::shutdown());
            }
        })
        .invoke_handler(command_registry::handler())
        .build()
}
