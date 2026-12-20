use std::{collections::HashSet, os::unix::fs::PermissionsExt, path::Path};

use crate::ExternalAgentKind;
use knovum_foundation::app_error::{AppError, AppResult};

pub(super) const EXE_EXTENSIONS: &[&str] = &[""];

pub async fn system_path() -> AppResult<String> {
    static PATH: tokio::sync::OnceCell<String> = tokio::sync::OnceCell::const_new();
    PATH.get_or_try_init(read_login_shell_path).await.cloned()
}

pub(super) fn is_executable(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|metadata| metadata.permissions().mode() & 0o111 != 0)
}

pub(super) fn detect_installed_clients() -> AppResult<HashSet<ExternalAgentKind>> {
    Ok(HashSet::new())
}

async fn read_login_shell_path() -> AppResult<String> {
    const SHELL_PATH_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
    let mut command = tokio::process::Command::new(shell);
    command
        .args([
            "-l",
            "-c",
            "printf '__KNOVUM_PATH__:%s:__KNOVUM_PATH__\\n' \"$PATH\"",
        ])
        .kill_on_drop(true);
    let output = match tokio::time::timeout(SHELL_PATH_TIMEOUT, command.output()).await {
        Ok(Ok(output)) => output,
        _ => return current_path(),
    };
    if !output.status.success() {
        return current_path();
    }
    extract_delimited(&String::from_utf8_lossy(&output.stdout), "__KNOVUM_PATH__:")
        .filter(|path| !path.is_empty())
        .ok_or_else(|| AppError::internal("The login shell returned an invalid PATH"))
}

fn current_path() -> AppResult<String> {
    std::env::var("PATH").map_err(|_| AppError::internal("PATH is not available to Knovum"))
}

pub(super) fn extract_delimited(text: &str, prefix: &str) -> Option<String> {
    let (_, rest) = text.split_once(prefix)?;
    let (path, _) = rest.split_once(":__KNOVUM_PATH__")?;
    Some(path.trim().to_owned())
}
