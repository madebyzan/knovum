use std::path::Path;

use base64::Engine;
use tokio::process::{Child, Command};

use super::super::SandboxBoundaries;
use crate::foundation::subprocess::{process_tree::ProcessTree, windows_job::WindowsJob};

pub(in super::super) const fn confined() -> bool {
    false
}
pub(in super::super) const SYSTEM: &str = "Windows";
pub(in super::super) const SHELL: &str = "Windows PowerShell 5.1, not bash or cmd: write PowerShell — cmdlets such as Get-ChildItem, Get-Content and Select-String, `$env:NAME` for environment variables, and `;` between statements";

/// The variables a command inherits. Everything else in Knovum's environment — provider keys,
/// tokens, the user's other secrets — stays out, as deepagents' `inherit_env=False` keeps it out.
pub(in super::super) const INHERITED: &[&str] = &[
    "SystemRoot",
    "SystemDrive",
    "windir",
    "ComSpec",
    "PATHEXT",
    "TEMP",
    "TMP",
    "USERNAME",
    "USERPROFILE",
    "HOMEDRIVE",
    "HOMEPATH",
    "APPDATA",
    "LOCALAPPDATA",
    "ProgramData",
    "ProgramFiles",
    "ProgramFiles(x86)",
    "CommonProgramFiles",
    "PSModulePath",
    "PROCESSOR_ARCHITECTURE",
    "NUMBER_OF_PROCESSORS",
    "OS",
];

/// PowerShell reads the command encoded, so no quoting stands between the Agent's command line and
/// the shell, and writes UTF-8, so non-ASCII output survives the pipe.
pub(super) fn shell(
    _workspace: &Path,
    _boundaries: &SandboxBoundaries,
    command_line: &str,
) -> Result<Command, String> {
    let script =
        format!("[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n{command_line}");
    let encoded: Vec<u8> = script.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let mut command = Command::new("powershell.exe");
    command
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-EncodedCommand",
        ])
        .arg(base64::engine::general_purpose::STANDARD.encode(encoded));
    Ok(command)
}

pub(super) fn spawn_in_process_tree(mut command: Command) -> Result<(Child, ProcessTree), String> {
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let job = WindowsJob::new()?;
    let child = command
        .spawn()
        .map_err(|error| format!("command-start-failed: {error}"))?;
    let tree = ProcessTree::new(&child, job)?;
    Ok((child, tree))
}
