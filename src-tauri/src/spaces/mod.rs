pub(crate) mod action_execution;
pub(crate) mod actions;
pub(crate) mod agent_artifacts;
pub(crate) mod agent_mcp_server;
pub(crate) mod assets;
pub(crate) mod authorization;
pub(crate) mod backup;
pub(crate) mod canvas_exchange;
mod canvas_view_state;
pub(crate) mod command_registry;
pub(crate) mod commands;
pub(crate) mod conversations;
pub(crate) mod db;
pub(crate) mod derivation;
pub(crate) mod enrichment;
pub(crate) mod export;
pub(crate) mod external_conversations;
pub(crate) mod ingestion;
pub(crate) mod knowledge;
pub(crate) mod nodes;
pub(crate) mod package;
mod previews;
pub(crate) mod queries;
pub(crate) mod reader_webview;
mod recovery;
mod run_control;
pub(crate) mod runs;
pub(crate) mod speech_studio;
pub(crate) mod structure;
pub(crate) mod video_edit_model;
pub(crate) mod voice_library;

pub(crate) use recovery::ready as await_runtime;
#[cfg(any(test, feature = "contract-codegen"))]
pub(crate) use run_control::RunControlReceipt;

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::Manager;
    tauri::plugin::Builder::new("spaces")
        .setup(|app, _api| {
            app.manage(
                conversations::tool_operations::concurrency::ToolInvocationConcurrency::default(),
            );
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
