#[cfg(all(unix, not(target_os = "macos")))]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

use std::path::{Path, PathBuf};

use crate::SandboxStatus;
use knovum_foundation::app_error::AppResult;

const ALLOWED_INHERITED_ENV: &[&str] = &[
    "HOME",
    "USER",
    "LOGNAME",
    "SHELL",
    "LANG",
    "LC_ALL",
    "TERM",
    "TMPDIR",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "SYSTEMROOT",
    "COMSPEC",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_CACHE_HOME",
    "XDG_RUNTIME_DIR",
];

/// Reports whether the host OS subprocess sandbox is available and enforced for external ACP agents.
pub fn probe_status() -> SandboxStatus {
    #[cfg(target_os = "macos")]
    {
        macos::probe_status()
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        linux::probe_status()
    }
    #[cfg(windows)]
    {
        windows::probe_status()
    }
}

/// Builds a scrubbed subprocess environment containing only minimal OS runtime variables plus
/// explicit allowlisted `extra` pairs (never leaking Knovum secrets or unrelated host tokens).
pub fn build_scrubbed_env(path: &str, extra: &[(String, String)]) -> Vec<(String, String)> {
    let mut env = Vec::new();
    for name in ALLOWED_INHERITED_ENV {
        if let Ok(value) = std::env::var(name) {
            if !value.is_empty() {
                env.push(((*name).to_owned(), value));
            }
        }
    }
    env.push(("PATH".to_owned(), path.to_owned()));
    for (name, value) in extra {
        if let Some(existing) = env.iter_mut().find(|(k, _)| k == name) {
            existing.1 = value.clone();
        } else {
            env.push((name.clone(), value.clone()));
        }
    }
    env
}

/// Wraps an external agent command in the OS-level subprocess sandbox (fail-closed when unavailable).
pub fn wrap_command(
    executable: &Path,
    args: &[String],
    workspace: &Path,
    env: &[(String, String)],
) -> AppResult<(PathBuf, Vec<String>)> {
    #[cfg(target_os = "macos")]
    {
        macos::wrap_command(executable, args, workspace, env)
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        linux::wrap_command(executable, args, workspace, env)
    }
    #[cfg(windows)]
    {
        windows::wrap_command(executable, args, workspace, env)
    }
}

#[cfg(test)]
#[path = "tests/mod.rs"]
mod tests;
