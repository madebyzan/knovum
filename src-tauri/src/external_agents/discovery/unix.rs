use std::{collections::HashSet, os::unix::fs::PermissionsExt, path::Path};

use crate::external_agents::ExternalAgentKind;
use crate::foundation::app_error::{AppError, AppResult};

pub(super) const EXE_EXTENSIONS: &[&str] = &[""];

pub async fn system_path() -> AppResult<String> {
    std::env::var("PATH").map_err(|_| AppError::internal("PATH is not available to Knovum"))
}

pub(super) fn is_executable(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|metadata| metadata.permissions().mode() & 0o111 != 0)
}

pub(super) fn detect_installed_clients() -> AppResult<HashSet<ExternalAgentKind>> {
    Ok(HashSet::new())
}
