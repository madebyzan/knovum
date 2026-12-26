#[cfg(target_os = "macos")]
mod macos;
#[cfg(all(unix, not(target_os = "macos")))]
mod unix;
#[cfg(windows)]
mod windows;

#[cfg(target_os = "macos")]
use macos as os;
#[cfg(all(unix, not(target_os = "macos")))]
use unix as os;
#[cfg(windows)]
use windows as os;

use std::path::PathBuf;

use crate::ExternalAgentInstallation;
use knovum_foundation::app_error::{AppError, AppResult};

pub use os::system_path;

pub fn find_executable(name: &str, path: &str) -> Option<PathBuf> {
    for directory in std::env::split_paths(path) {
        for extension in os::EXE_EXTENSIONS {
            let candidate = directory.join(format!("{name}{extension}"));
            if candidate.is_file() && os::is_executable(&candidate) {
                return Some(candidate);
            }
        }
    }
    None
}

pub async fn detect_external_agent_installations() -> AppResult<Vec<ExternalAgentInstallation>> {
    let path = system_path().await?;
    tokio::task::spawn_blocking(move || -> AppResult<Vec<ExternalAgentInstallation>> {
        let installed_clients = os::detect_installed_clients()?;
        let sandbox_status = crate::sandbox::probe_status();
        Ok(super::catalog::all_agents()
            .iter()
            .map(|agent| {
                let descriptor = &agent.descriptor;
                let executable_path = descriptor
                    .executable_names
                    .iter()
                    .find_map(|name| find_executable(name, &path))
                    .map(|path| path.to_string_lossy().into_owned());
                let detected =
                    executable_path.is_some() || installed_clients.contains(&descriptor.kind);
                ExternalAgentInstallation {
                    kind: descriptor.kind.clone(),
                    detected,
                    executable_path,
                    sandbox_status: sandbox_status.clone(),
                }
            })
            .collect())
    })
    .await
    .map_err(|error| AppError::internal(error.to_string()))?
}

#[cfg(all(test, target_os = "macos"))]
use macos::extract_delimited;

#[cfg(test)]
#[path = "../tests/discovery.rs"]
mod tests;
