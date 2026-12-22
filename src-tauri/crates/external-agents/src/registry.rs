use std::path::{Path, PathBuf};

use agent_client_protocol::{AcpAgent, AcpAgentConfig};

use super::{
    catalog::{self, AcpLaunch},
    discovery, sandbox, ExternalAgentDescriptor, ExternalAgentKind,
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

pub fn descriptors() -> Vec<ExternalAgentDescriptor> {
    catalog::all_agents()
        .iter()
        .map(|agent| agent.descriptor.clone())
        .collect()
}

pub(super) fn runtime(
    kind: ExternalAgentKind,
    workspace: &Path,
    path: &str,
    environment: Vec<(&'static str, String)>,
) -> AppResult<AcpAgent> {
    let agent = catalog::find_agent(kind.as_str()).ok_or_else(|| {
        AppError::new(
            AppErrorCode::AgentUnavailable,
            format!("External Agent '{}' is not registered in the catalog", kind),
        )
    })?;
    let executable = agent
        .descriptor
        .executable_names
        .iter()
        .find_map(|name| discovery::find_executable(name, path))
        .ok_or_else(|| {
            AppError::new(
                AppErrorCode::AgentUnavailable,
                format!(
                    "{} execution entry was not found in PATH ({}). A desktop application installation does not provide this entry automatically.",
                    agent.descriptor.display_name,
                    agent.descriptor.executable_names.join(", ")
                ),
            )
        })?;

    let mut extra_env: Vec<(String, String)> = environment
        .into_iter()
        .map(|(k, v)| (k.to_owned(), v))
        .collect();
    let (launch_bin, launch_args): (PathBuf, Vec<String>) = match agent.launch {
        AcpLaunch::NodeAdapter {
            package,
            executable_env_var,
        } => {
            if let Some(env_var) = executable_env_var {
                extra_env.push((env_var, executable.to_string_lossy().into_owned()));
            }
            node_adapter_command(&package, path)?
        }
        AcpLaunch::Executable { arguments, env } => {
            extra_env.extend(env);
            (executable, arguments)
        }
        AcpLaunch::Server => (executable, Vec::new()),
    };

    let scrubbed = sandbox::build_scrubbed_env(path, &extra_env);
    let (sandbox_bin, sandbox_args) =
        sandbox::wrap_command(&launch_bin, &launch_args, workspace, &scrubbed)?;
    let config = AcpAgentConfig::new(sandbox_bin)
        .args(sandbox_args)
        .envs(scrubbed);
    Ok(AcpAgent::new(config))
}

/// Ensures npm adapter specs are strictly pinned to an exact semver version (never `@latest` or unpinned).
pub(super) fn is_pinned_adapter_spec(package: &str) -> bool {
    let Some((_, version)) = package.rsplit_once('@') else {
        return false;
    };
    let core = version.split('-').next().unwrap_or(version);
    !version.is_empty()
        && version != "latest"
        && core.split('.').count() == 3
        && core
            .split('.')
            .all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()))
}

fn node_adapter_command(package: &str, path: &str) -> AppResult<(PathBuf, Vec<String>)> {
    if !is_pinned_adapter_spec(package) {
        return Err(AppError::invalid(format!(
            "Refusing to launch unpinned npm adapter package '{package}'"
        )));
    }
    let npx = discovery::find_executable("npx", path).ok_or_else(|| {
        AppError::new(
            AppErrorCode::AgentUnavailable,
            "Node.js package runner (npx) was not found in PATH. Install Node.js to use this Agent.",
        )
    })?;
    Ok((npx, vec!["--yes".to_owned(), package.to_owned()]))
}

#[cfg(test)]
#[path = "tests/registry.rs"]
mod tests;
