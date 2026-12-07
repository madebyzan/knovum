#[macro_use]
mod declarations;
macro_rules! command_handler {
    ($($path:path),* $(,)?) => { tauri::generate_handler![$($path),*] };
}
macro_rules! command_name {
    ($name:ident) => { stringify!($name) };
    ($head:ident::$($rest:ident)::+) => { command_name!($($rest)::+) };
}
macro_rules! command_names {
    ($($($segments:ident)::+),* $(,)?) => { &[ $(command_name!($($segments)::+)),* ] };
}
mod execution;
mod knowledge;
mod workspace;

use std::collections::HashSet;
use std::sync::LazyLock;

use tauri::ipc::Invoke;

static WORKSPACE_COMMANDS: LazyLock<HashSet<&'static str>> = LazyLock::new(|| {
    let names: &'static [&'static str] = knovum_workspace_commands!(command_names);
    names.iter().copied().collect()
});
static KNOWLEDGE_COMMANDS: LazyLock<HashSet<&'static str>> = LazyLock::new(|| {
    let names: &'static [&'static str] = knovum_knowledge_commands!(command_names);
    names.iter().copied().collect()
});

/// Routes an invoke to the one handler set that declares its command name, so the payload of the
/// other sets is never copied. Unlisted names reach the execution set, which rejects them.
pub(super) fn handler() -> impl Fn(Invoke<tauri::Wry>) -> bool + Send + Sync + 'static {
    let workspace = workspace::handler();
    let knowledge = knowledge::handler();
    let execution = execution::handler();
    move |invoke| {
        let command = invoke.message.command();
        if WORKSPACE_COMMANDS.contains(command) {
            workspace(invoke)
        } else if KNOWLEDGE_COMMANDS.contains(command) {
            knowledge(invoke)
        } else {
            execution(invoke)
        }
    }
}

#[cfg(any(test, feature = "contract-codegen"))]
pub(crate) fn all_command_names() -> Vec<&'static str> {
    let workspace: &[&str] = knovum_workspace_commands!(command_names);
    let knowledge: &[&str] = knovum_knowledge_commands!(command_names);
    let execution: &[&str] = knovum_execution_commands!(command_names);
    workspace
        .iter()
        .chain(knowledge.iter())
        .chain(execution.iter())
        .copied()
        .collect()
}
