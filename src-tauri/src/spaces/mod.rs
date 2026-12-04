mod action_execution;
pub(crate) mod actions;
pub(crate) mod agent_artifacts;
pub(crate) mod assets;
pub(crate) mod authorization;
pub(crate) mod backup;
pub(crate) mod canvas_exchange;
mod canvas_view_state;
mod clipboard_content;
mod command_registry;
pub(crate) mod commands;
pub(crate) mod conversations;
pub(crate) mod db;
pub(crate) mod derivation;
pub(crate) mod external_conversations;
pub(crate) mod knowledge;
pub(crate) mod mcp;
pub(crate) mod nodes;
pub(crate) mod package;
mod previews;
pub(crate) mod queries;
pub(crate) mod reader_webview;
mod recovery;
mod run_control;
mod run_execution;
pub(crate) mod runs;
pub(crate) mod speech;
pub(crate) mod structure;

pub(crate) use recovery::ready as await_runtime;
pub(crate) use run_control::RunControlReceipt;

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::Manager;
    tauri::plugin::Builder::new("spaces")
        .setup(|app, _api| {
            app.manage(
                conversations::tool_operations::concurrency::ToolInvocationConcurrency::default(),
            );
            app.manage(mcp::client_access::ClientAccessState::default());
            recovery::start(app.clone());
            Ok(())
        })
        .on_event(|_app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                tauri::async_runtime::block_on(async {
                    futures::future::join(
                        external_conversations::shutdown(),
                        crate::agent_runtime::process::pool::shutdown(),
                    )
                    .await;
                });
            }
        })
        .invoke_handler(command_registry::handler())
        .build()
}
