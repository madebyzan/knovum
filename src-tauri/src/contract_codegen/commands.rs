use std::collections::BTreeSet;
use std::path::Path;

pub(super) fn export(core_output: &Path) -> Result<(), String> {
    let mut all = BTreeSet::new();
    for spec in crate::foundation::tauri_commands::NON_SPACES_PLUGINS {
        let _ = spec.allow_all_default;
        for command in spec.commands {
            all.insert(format!("plugin:{}|{command}", spec.name));
        }
    }
    for command in crate::spaces::command_registry::all_command_names() {
        all.insert(format!("plugin:spaces|{command}"));
    }

    let mut source =
        String::from("// Generated from Rust contracts. Do not edit.\nconst tauriCommands = [\n");
    for command in &all {
        source.push_str(&format!("  {command:?},\n"));
    }
    source.push_str(
        "] as const;\n\nexport type TauriCommandName = (typeof tauriCommands)[number];\n",
    );
    std::fs::write(core_output.join("tauri-commands.ts"), source).map_err(|e| e.to_string())
}
