//! Single-source ACP Desktop Agent catalog populated exclusively from verified Knovum Cloud
//! registry snapshots (no duplicated hardcoded Rust agent tables or `builtin + overlay` merging).

use std::sync::{LazyLock, RwLock};

use super::{
    contracts::{is_valid_agent_id, RemoteAgentSpec},
    registry::is_pinned_adapter_spec,
    ExternalAgentConnectionKind, ExternalAgentDescriptor, ExternalAgentHelp, ExternalAgentKind,
};

#[derive(Clone, Debug)]
pub(super) enum AcpLaunch {
    NodeAdapter {
        package: String,
        executable_env_var: Option<String>,
    },
    Executable {
        arguments: Vec<String>,
        env: Vec<(String, String)>,
    },
    Server,
}

#[derive(Clone, Debug, Default)]
pub(super) struct DesktopClientHints {
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub macos_bundle_ids: Vec<String>,
    #[cfg_attr(not(target_os = "windows"), allow(dead_code))]
    pub windows_display_names: Vec<String>,
}

#[derive(Clone, Debug)]
pub(super) struct ResolvedAgent {
    pub descriptor: ExternalAgentDescriptor,
    pub launch: AcpLaunch,
    pub desktop_client: DesktopClientHints,
    pub sort_order: i32,
}

static STORE: LazyLock<RwLock<Vec<ResolvedAgent>>> = LazyLock::new(|| RwLock::new(Vec::new()));

fn is_safe_executable_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
}

fn is_safe_launch_env_key(key: &str) -> bool {
    const FORBIDDEN: &[&str] = &[
        "PATH",
        "HOME",
        "SHELL",
        "USER",
        "TMPDIR",
        "NODE_OPTIONS",
        "NODE_EXTRA_CA_CERTS",
        "PYTHONPATH",
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "ALL_PROXY",
        "NO_PROXY",
    ];
    !key.is_empty()
        && key.len() <= 64
        && key.bytes().next().is_some_and(|b| b.is_ascii_uppercase())
        && key
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
        && !FORBIDDEN.contains(&key)
        && !key.starts_with("LD_")
        && !key.starts_with("DYLD_")
        && !key.starts_with("SSL_CERT_")
}

fn validate_agent(spec: RemoteAgentSpec) -> Option<ResolvedAgent> {
    if !is_valid_agent_id(&spec.id)
        || spec.display_name.trim().is_empty()
        || spec.executable_names.is_empty()
        || !spec
            .executable_names
            .iter()
            .all(|name| is_safe_executable_name(name))
        || !spec.documentation_url.starts_with("https://")
        || !spec.setup_url.starts_with("https://")
    {
        return None;
    }
    if spec
        .launch_env
        .keys()
        .any(|key| !is_safe_launch_env_key(key))
    {
        return None;
    }
    let launch = match spec.connection_kind {
        ExternalAgentConnectionKind::NodeAdapter => {
            let package = spec.npm_adapter_package?;
            if !is_pinned_adapter_spec(&package) {
                return None;
            }
            if let Some(env_var) = spec.adapter_executable_env_var.as_deref() {
                if !is_safe_launch_env_key(env_var) {
                    return None;
                }
            }
            AcpLaunch::NodeAdapter {
                package,
                executable_env_var: spec.adapter_executable_env_var,
            }
        }
        ExternalAgentConnectionKind::ExecutableCli => AcpLaunch::Executable {
            arguments: spec.launch_args,
            env: spec.launch_env.into_iter().collect(),
        },
        ExternalAgentConnectionKind::StandaloneServer => AcpLaunch::Server,
    };
    Some(ResolvedAgent {
        descriptor: ExternalAgentDescriptor {
            kind: ExternalAgentKind::from(spec.id.as_str()),
            display_name: spec.display_name,
            executable_names: spec.executable_names,
            help: ExternalAgentHelp {
                connection: spec.connection_kind,
                documentation_url: spec.documentation_url,
                setup_url: spec.setup_url,
            },
        },
        launch,
        desktop_client: DesktopClientHints {
            macos_bundle_ids: spec.macos_bundle_ids,
            windows_display_names: spec.windows_display_names,
        },
        sort_order: spec.sort_order,
    })
}

/// Atomically replaces the active ACP Desktop Agent catalog from a verified registry snapshot.
/// Malformed, unpinned, or unsafe entries are rejected fail-closed.
pub fn apply_snapshot_agents(specs: Vec<RemoteAgentSpec>) -> usize {
    let mut validated: Vec<ResolvedAgent> = specs.into_iter().filter_map(validate_agent).collect();
    validated.sort_by_key(|agent| agent.sort_order);
    let count = validated.len();
    let mut guard = STORE
        .write()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    *guard = validated;
    count
}

pub(super) fn all_agents() -> Vec<ResolvedAgent> {
    STORE
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .clone()
}

pub(super) fn find_agent(kind: &str) -> Option<ResolvedAgent> {
    STORE
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .iter()
        .find(|agent| agent.descriptor.kind.as_str() == kind)
        .cloned()
}
