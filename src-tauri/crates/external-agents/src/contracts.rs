use std::{borrow::Borrow, collections::BTreeMap, fmt, ops::Deref};

use knovum_foundation::app_error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Data-driven ACP Desktop Agent identifier (e.g. `"codex"`, `"claude_code"`, `"hermes"`,
/// or any new agent published via Knovum Cloud's signed registry without a desktop release).
#[derive(
    Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(try_from = "String", into = "String")]
pub struct ExternalAgentKind(String);

impl TryFrom<String> for ExternalAgentKind {
    type Error = String;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::parse(&value).map_err(|error| error.message)
    }
}

impl From<ExternalAgentKind> for String {
    fn from(value: ExternalAgentKind) -> Self {
        value.0
    }
}

impl ts_rs::TS for ExternalAgentKind {
    type WithoutGenerics = Self;
    type OptionInnerType = Self;

    fn decl(_cfg: &ts_rs::Config) -> String {
        "type ExternalAgentKind = string;".to_owned()
    }

    fn decl_concrete(cfg: &ts_rs::Config) -> String {
        Self::decl(cfg)
    }

    fn name(_cfg: &ts_rs::Config) -> String {
        "ExternalAgentKind".to_owned()
    }

    fn inline(_cfg: &ts_rs::Config) -> String {
        "string".to_owned()
    }

    fn inline_flattened(_cfg: &ts_rs::Config) -> String {
        panic!("ExternalAgentKind cannot be flattened")
    }

    fn output_path() -> Option<std::path::PathBuf> {
        Some(std::path::PathBuf::from("ai/ExternalAgentKind.ts"))
    }
}

impl ExternalAgentKind {
    pub fn parse(raw: impl AsRef<str>) -> AppResult<Self> {
        let trimmed = raw.as_ref().trim();
        if !is_valid_agent_id(trimmed) {
            return Err(AppError::invalid(format!(
                "Invalid external agent identifier '{trimmed}'"
            )));
        }
        Ok(Self(trimmed.to_owned()))
    }

    pub fn from_static(agent_id: &'static str) -> Self {
        debug_assert!(is_valid_agent_id(agent_id));
        Self(agent_id.to_owned())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

pub fn is_valid_agent_id(agent_id: &str) -> bool {
    !agent_id.is_empty()
        && agent_id.len() <= 64
        && agent_id
            .bytes()
            .next()
            .is_some_and(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        && agent_id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'-' | b'_'))
}

impl Deref for ExternalAgentKind {
    type Target = str;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl AsRef<str> for ExternalAgentKind {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

impl Borrow<str> for ExternalAgentKind {
    fn borrow(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for ExternalAgentKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl From<&str> for ExternalAgentKind {
    fn from(value: &str) -> Self {
        Self(value.to_owned())
    }
}

impl PartialEq<&str> for ExternalAgentKind {
    fn eq(&self, other: &&str) -> bool {
        self.0 == *other
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ExternalAgentDescriptor {
    pub kind: ExternalAgentKind,
    pub display_name: String,
    pub logo_url: Option<String>,
    pub logo_monochrome: bool,
    pub executable_names: Vec<String>,
    pub help: ExternalAgentHelp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum ExternalAgentConnectionKind {
    ExecutableCli,
    NodeAdapter,
    StandaloneServer,
}

#[derive(Debug, Clone, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ExternalAgentHelp {
    pub connection: ExternalAgentConnectionKind,
    pub documentation_url: String,
    pub setup_url: String,
}

/// Remote ACP Desktop Agent entry synced from a verified registry snapshot.
/// Never carries privilege-escalation flags (`trustedSessionMode` is forbidden).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteAgentSpec {
    pub id: String,
    pub display_name: String,
    #[serde(default)]
    pub logo_url: Option<String>,
    #[serde(default)]
    pub logo_monochrome: bool,
    pub connection_kind: ExternalAgentConnectionKind,
    pub executable_names: Vec<String>,
    #[serde(default)]
    pub launch_args: Vec<String>,
    #[serde(default)]
    pub launch_env: BTreeMap<String, String>,
    #[serde(default)]
    pub npm_adapter_package: Option<String>,
    #[serde(default)]
    pub adapter_executable_env_var: Option<String>,
    #[serde(default)]
    pub macos_bundle_ids: Vec<String>,
    #[serde(default)]
    pub windows_display_names: Vec<String>,
    pub documentation_url: String,
    pub setup_url: String,
    #[serde(default = "default_sort_order")]
    pub sort_order: i32,
}

const fn default_sort_order() -> i32 {
    100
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

/// Optional media artifact deliverables an external Desktop Agent can produce via its own tools/MCP.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS, schemars::JsonSchema,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum ArtifactDeliverable {
    Image,
    Video,
}

/// Unified Codex-style approval mode shared across Knovum Built-in Agent and External Desktop Agents:
/// - `read_only`: read-only inspection; every mutating or execution request requires confirmation.
/// - `workspace_auto`: auto-approves operations scoped to the current space/workspace; asks for out-of-scope or execution requests.
/// - `full_access`: auto-approves all agent tool and permission requests (explicit high-risk mode).
#[derive(
    Debug,
    Clone,
    Copy,
    Default,
    PartialEq,
    Eq,
    Hash,
    Serialize,
    Deserialize,
    TS,
    schemars::JsonSchema,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum AgentApprovalMode {
    ReadOnly,
    #[default]
    WorkspaceAuto,
    FullAccess,
}

/// User decision returned for an interactive agent approval prompt.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS, schemars::JsonSchema,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum AgentApprovalDecision {
    AllowOnce,
    RejectOnce,
}

/// Interactive approval prompt emitted to the desktop shell when an agent requests a gated action.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct AgentApprovalRequest {
    pub request_id: String,
    pub agent_label: String,
    pub title: String,
    pub tool_kind: String,
    pub paths: Vec<String>,
    pub approval_mode: AgentApprovalMode,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export_to = "ai/")]
#[serde(
    tag = "status",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum SandboxStatus {
    Enforced { backend: String },
    Unavailable { reason: String },
}

#[derive(Debug, Clone, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ExternalAgentInstallation {
    pub kind: ExternalAgentKind,
    /// A registered desktop application or configured execution entry was found.
    pub detected: bool,
    /// ACP host/server entry only. Never a desktop application's GUI executable.
    pub executable_path: Option<String>,
    /// Current OS subprocess sandbox readiness for spawning this external agent.
    pub sandbox_status: SandboxStatus,
}
