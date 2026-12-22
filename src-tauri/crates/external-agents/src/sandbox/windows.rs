use std::path::{Path, PathBuf};

use crate::SandboxStatus;
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

pub(super) fn probe_status() -> SandboxStatus {
    SandboxStatus::Unavailable {
        reason: "Windows OS subprocess sandbox is not yet enforced; agent runs in an isolated workspace with a scrubbed environment".to_owned(),
    }
}

pub(super) fn wrap_command(
    executable: &Path,
    args: &[String],
    workspace: &Path,
    _env: &[(String, String)],
) -> AppResult<(PathBuf, Vec<String>)> {
    if !workspace.is_dir() {
        return Err(AppError::new(
            AppErrorCode::AgentUnavailable,
            "Refusing to spawn external agent without a prepared isolated workspace",
        ));
    }
    Ok((executable.to_path_buf(), args.to_vec()))
}
