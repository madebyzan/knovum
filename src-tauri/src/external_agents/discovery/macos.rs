use std::{collections::HashSet, os::unix::fs::PermissionsExt, path::Path};

use crate::external_agents::ExternalAgentKind;
use crate::foundation::app_error::{AppError, AppResult};

pub(super) const EXE_EXTENSIONS: &[&str] = &[""];

/// The PATH a Terminal would have. A Finder-launched app inherits launchd's bare PATH, so the
/// login shell is asked — once per app session, as editors resolve the shell environment: the
/// login shell sources the user's profile, which costs every Agent launch the profile's start-up
/// time when asked again each time. A failed read is not kept, so the next launch asks again.
pub async fn system_path() -> AppResult<String> {
    static PATH: tokio::sync::OnceCell<String> = tokio::sync::OnceCell::const_new();
    PATH.get_or_try_init(read_login_shell_path).await.cloned()
}

pub(super) fn is_executable(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|metadata| metadata.permissions().mode() & 0o111 != 0)
}

pub(super) fn detect_installed_clients() -> AppResult<HashSet<ExternalAgentKind>> {
    super::super::installed_clients::detect()
}

async fn read_login_shell_path() -> AppResult<String> {
    const SHELL_PATH_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);
    let shell = std::env::var("SHELL")
        .map_err(|_| AppError::internal("The macOS login shell is not available to Knovum"))?;
    let mut command = tokio::process::Command::new(shell);
    command
        .args([
            "-l",
            "-i",
            "-c",
            "echo \"__KNOVUM_PATH__:$PATH:__KNOVUM_PATH__\"",
        ])
        .kill_on_drop(true);
    let output = tokio::time::timeout(SHELL_PATH_TIMEOUT, command.output())
        .await
        .map_err(|_| AppError::internal("Reading the macOS login-shell PATH timed out"))?
        .map_err(|error| AppError::internal(error.to_string()))?;
    if !output.status.success() {
        return Err(AppError::internal(format!(
            "The macOS login shell exited with {} while reading PATH",
            output.status
        )));
    }
    extract_delimited(&String::from_utf8_lossy(&output.stdout), "__KNOVUM_PATH__:")
        .filter(|path| !path.is_empty())
        .ok_or_else(|| AppError::internal("The macOS login shell returned an invalid PATH"))
}

pub(super) fn extract_delimited(text: &str, prefix: &str) -> Option<String> {
    let (_, rest) = text.split_once(prefix)?;
    let (path, _) = rest.split_once(":__KNOVUM_PATH__")?;
    Some(path.trim().to_owned())
}
