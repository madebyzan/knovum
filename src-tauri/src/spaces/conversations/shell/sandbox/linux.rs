use std::path::Path;

use tokio::process::{Child, Command};

use super::super::SandboxBoundaries;
use crate::foundation::subprocess::process_tree::ProcessTree;

pub(in super::super) const CONFINED: bool = true;
pub(in super::super) const SYSTEM: &str = "Linux";
pub(in super::super) const SHELL: &str = "sh";

/// The variables a command inherits. Everything else in Knovum's environment — provider keys,
/// tokens, the user's other secrets — stays out, as deepagents' `inherit_env=False` keeps it out.
pub(in super::super) const INHERITED: &[&str] = &[
    "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR", "TZ",
];

pub(super) fn shell(
    workspace: &Path,
    _boundaries: &SandboxBoundaries,
    command_line: &str,
) -> Result<Command, String> {
    let mut command = Command::new("bwrap");
    for path in ["/usr", "/bin", "/lib", "/lib64", "/etc"] {
        if Path::new(path).exists() {
            command.args(["--ro-bind", path, path]);
        }
    }
    command
        .args([
            "--die-with-parent",
            "--new-session",
            "--unshare-net",
            "--unshare-pid",
            "--as-pid-1",
            "--dev",
            "/dev",
            "--proc",
            "/proc",
            "--tmpfs",
            "/tmp",
            "--bind",
        ])
        .arg(workspace)
        .args([
            "/workspace",
            "--chdir",
            "/workspace",
            "--setenv",
            "HOME",
            "/tmp",
            "--setenv",
            "PATH",
            "/usr/bin:/bin",
            "/bin/sh",
            "-c",
            command_line,
        ]);
    Ok(command)
}

pub(super) fn spawn_in_process_tree(mut command: Command) -> Result<(Child, ProcessTree), String> {
    command.process_group(0);
    let child = command
        .spawn()
        .map_err(|error| format!("command-start-failed: {error}"))?;
    let tree = ProcessTree::new(&child)?;
    Ok((child, tree))
}
