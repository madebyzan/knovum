use std::{collections::HashSet, path::Path};

use crate::external_agents::ExternalAgentKind;
use crate::foundation::app_error::{AppError, AppResult};

pub(super) const EXE_EXTENSIONS: &[&str] = &["", ".exe", ".cmd", ".bat"];

pub async fn system_path() -> AppResult<String> {
    std::env::var("PATH").map_err(|_| AppError::internal("PATH is not available to Knovum"))
}

pub(super) fn is_executable(path: &Path) -> bool {
    path.is_file()
}

pub(super) fn detect_installed_clients() -> AppResult<HashSet<ExternalAgentKind>> {
    super::super::installed_clients::detect()
}
