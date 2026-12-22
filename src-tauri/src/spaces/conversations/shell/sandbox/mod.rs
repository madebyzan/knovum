//! How a command line becomes a process on this computer: which shell reads it, what confines it,
//! and what environment it sees.

#[cfg(all(unix, not(target_os = "macos")))]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

#[cfg(all(unix, not(target_os = "macos")))]
use linux as os;
#[cfg(target_os = "macos")]
use macos as os;
#[cfg(windows)]
use windows as os;

use std::{ffi::OsString, path::Path, process::Stdio, time::Duration};

use super::{
    output::{self, Exit, Finished},
    SandboxBoundaries,
};

pub(super) use os::{confined, INHERITED, SHELL, SYSTEM};

/// Runs `command_line` in `workspace` until it exits or `timeout` passes. Every process it started
/// ends with it — a background process too, which would otherwise hold the output open.
pub(super) async fn run(
    workspace: &Path,
    boundaries: &SandboxBoundaries,
    command_line: &str,
    timeout: Duration,
) -> Result<Finished, String> {
    tokio::fs::create_dir_all(workspace)
        .await
        .map_err(|error| error.to_string())?;
    let mut command = os::shell(workspace, boundaries, command_line)?;
    command
        .current_dir(workspace)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .env_clear()
        .envs(environment().await?);
    #[cfg(target_os = "linux")]
    command.env("HOME", "/tmp");
    let (mut child, mut tree) = os::spawn_in_process_tree(command)?;
    let stdout = child.stdout.take().ok_or("command-output-unavailable")?;
    let stderr = child.stderr.take().ok_or("command-output-unavailable")?;
    let (exit, output) = tokio::join!(
        async {
            let exit = match tokio::time::timeout(timeout, child.wait()).await {
                Ok(Ok(status)) => Ok(status.code().map_or(Exit::Signal, Exit::Code)),
                Ok(Err(error)) => Err(error.to_string()),
                Err(_) => Ok(Exit::TimedOut),
            };
            tree.terminate();
            exit
        },
        output::capture(stdout, stderr),
    );
    Ok(Finished {
        output,
        exit: exit?,
    })
}

async fn environment() -> Result<Vec<(OsString, OsString)>, String> {
    let path = crate::external_agents::discovery::system_path()
        .await
        .map_err(|error| error.to_string())?;
    Ok(INHERITED
        .iter()
        .filter_map(|name| std::env::var_os(name).map(|value| (OsString::from(name), value)))
        .chain([(OsString::from("PATH"), OsString::from(path))])
        .collect())
}
