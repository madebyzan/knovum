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
            arguments,
            env,
        } => {
            extra_env.extend(env);
            if let Some(env_var) = executable_env_var {
                extra_env.push((env_var, executable.to_string_lossy().into_owned()));
            }
            let (npx, mut npx_args) = node_adapter_command(&package, path)?;
            npx_args.extend(arguments);
            (npx, npx_args)
        }
        AcpLaunch::Executable { arguments, env } => {
            extra_env.extend(env);
            (executable, arguments)
        }
        AcpLaunch::Server { arguments, env } => {
            extra_env.extend(env);
            (executable, arguments)
        }
    };

    let scrubbed = sandbox::build_scrubbed_env(path, &extra_env);
    let (sandbox_bin, sandbox_args) =
        sandbox::wrap_command(&launch_bin, &launch_args, workspace, &scrubbed)?;
    let config = AcpAgentConfig::new(sandbox_bin)
        .args(sandbox_args)
        .envs(scrubbed);
    Ok(AcpAgent::new(config))
}

/// Ensures npm adapter specs have a valid package name and are strictly pinned to an exact semver
/// version (never `@latest`, unpinned, or option-flag-like names such as `--eval@1.0.0`).
pub(super) fn is_pinned_adapter_spec(package: &str) -> bool {
    let Some((name, version)) = package.rsplit_once('@') else {
        return false;
    };
    if !is_valid_npm_package_name(name) || version.is_empty() || version == "latest" {
        return false;
    }
    let (core, prerelease) = match version.split_once('-') {
        Some((c, pre)) => (c, Some(pre)),
        None => (version, None),
    };
    let core_ok = core.split('.').count() == 3
        && core
            .split('.')
            .all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()));
    let pre_ok = prerelease.is_none_or(|pre| {
        !pre.is_empty()
            && pre
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-'))
    });
    core_ok && pre_ok
}

fn is_valid_npm_package_name(name: &str) -> bool {
    if name.is_empty() || name.len() > 214 {
        return false;
    }
    let valid_segment = |segment: &str| {
        !segment.is_empty()
            && segment
                .bytes()
                .next()
                .is_some_and(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
            && segment.bytes().all(|b| {
                b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'-' | b'_')
            })
    };
    if let Some(rest) = name.strip_prefix('@') {
        let Some((scope, pkg)) = rest.split_once('/') else {
            return false;
        };
        !pkg.contains('/') && valid_segment(scope) && valid_segment(pkg)
    } else {
        !name.contains('/') && valid_segment(name)
    }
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
