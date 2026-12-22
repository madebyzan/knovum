use std::{path::Path, sync::Arc};

use agent_client_protocol::{
    schema::v1::{
        PermissionOptionKind, RequestPermissionOutcome, RequestPermissionRequest,
        RequestPermissionResponse, SelectedPermissionOutcome, ToolKind,
    },
    Error,
};
use futures::future::BoxFuture;
use tokio_util::sync::CancellationToken;

use crate::{AgentApprovalDecision, AgentApprovalMode, AgentApprovalRequest};

/// Async interactive callback used when a permission request requires explicit user confirmation.
pub type ApprovalHandler =
    Arc<dyn Fn(AgentApprovalRequest) -> BoxFuture<'static, AgentApprovalDecision> + Send + Sync>;

/// Per-session Codex-style approval policy (`read_only` | `workspace_auto` | `full_access`)
/// paired with an optional interactive UI approval handler.
#[derive(Clone)]
pub struct ApprovalPolicy {
    pub mode: AgentApprovalMode,
    pub agent_label: String,
    pub handler: Option<ApprovalHandler>,
}

impl std::fmt::Debug for ApprovalPolicy {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ApprovalPolicy")
            .field("mode", &self.mode)
            .field("agent_label", &self.agent_label)
            .field("has_handler", &self.handler.is_some())
            .finish()
    }
}

impl Default for ApprovalPolicy {
    fn default() -> Self {
        Self {
            mode: AgentApprovalMode::default(),
            agent_label: "Desktop Agent".to_owned(),
            handler: None,
        }
    }
}

impl ApprovalPolicy {
    pub fn new(mode: AgentApprovalMode) -> Self {
        Self {
            mode,
            ..Self::default()
        }
    }

    pub fn with_agent_label(mut self, label: impl Into<String>) -> Self {
        self.agent_label = label.into();
        self
    }

    pub fn with_handler(mut self, handler: ApprovalHandler) -> Self {
        self.handler = Some(handler);
        self
    }
}

enum PolicyVerdict {
    Allow,
    PromptUser,
}

fn evaluate_request(
    request: &RequestPermissionRequest,
    workspace: &Path,
    mode: AgentApprovalMode,
) -> PolicyVerdict {
    match mode {
        AgentApprovalMode::FullAccess => PolicyVerdict::Allow,
        AgentApprovalMode::ReadOnly => match request.tool_call.fields.kind {
            Some(ToolKind::Read | ToolKind::Search | ToolKind::Think) => PolicyVerdict::Allow,
            _ => PolicyVerdict::PromptUser,
        },
        AgentApprovalMode::WorkspaceAuto => {
            let kind_auto = matches!(
                request.tool_call.fields.kind,
                Some(
                    ToolKind::Read
                        | ToolKind::Search
                        | ToolKind::Think
                        | ToolKind::Edit
                        | ToolKind::Fetch
                )
            );
            if !kind_auto {
                return PolicyVerdict::PromptUser;
            }
            let locations_contained = request
                .tool_call
                .fields
                .locations
                .as_deref()
                .unwrap_or(&[])
                .iter()
                .all(|loc| is_path_within_workspace(&loc.path, workspace));
            if locations_contained {
                PolicyVerdict::Allow
            } else {
                PolicyVerdict::PromptUser
            }
        }
    }
}

fn is_path_within_workspace(candidate: &Path, workspace: &Path) -> bool {
    let resolved_workspace =
        dunce::canonicalize(workspace).unwrap_or_else(|_| workspace.to_path_buf());
    let resolved_candidate = if candidate.is_absolute() {
        dunce::canonicalize(candidate).unwrap_or_else(|_| candidate.to_path_buf())
    } else {
        let joined = resolved_workspace.join(candidate);
        dunce::canonicalize(&joined).unwrap_or(joined)
    };
    resolved_candidate.starts_with(&resolved_workspace)
}

fn tool_kind_label(kind: Option<ToolKind>) -> &'static str {
    match kind {
        Some(ToolKind::Read) => "read",
        Some(ToolKind::Edit) => "edit",
        Some(ToolKind::Delete) => "delete",
        Some(ToolKind::Move) => "move",
        Some(ToolKind::Search) => "search",
        Some(ToolKind::Execute) => "execute",
        Some(ToolKind::Think) => "think",
        Some(ToolKind::Fetch) => "fetch",
        Some(ToolKind::SwitchMode) => "switch_mode",
        _ => "other",
    }
}

/// Evaluates an ACP permission request under `policy`, invoking the interactive `ApprovalHandler`
/// whenever the current `AgentApprovalMode` requires explicit user confirmation.
/// Never selects `AllowAlways` so grants always remain scoped to the individual operation.
pub async fn authorize(
    request: &RequestPermissionRequest,
    workspace: &Path,
    policy: &ApprovalPolicy,
    cancellation: &CancellationToken,
) -> Result<RequestPermissionResponse, Error> {
    if cancellation.is_cancelled() {
        return Ok(RequestPermissionResponse::new(
            RequestPermissionOutcome::Cancelled,
        ));
    }

    let allow_once = request
        .options
        .iter()
        .find(|option| option.kind == PermissionOptionKind::AllowOnce);
    let reject_once = request
        .options
        .iter()
        .find(|option| option.kind == PermissionOptionKind::RejectOnce)
        .or_else(|| {
            request
                .options
                .iter()
                .find(|option| option.kind == PermissionOptionKind::RejectAlways)
        });

    let permit = match evaluate_request(request, workspace, policy.mode) {
        PolicyVerdict::Allow => true,
        PolicyVerdict::PromptUser => {
            if let Some(handler) = &policy.handler {
                let prompt = AgentApprovalRequest {
                    request_id: uuid::Uuid::new_v4().to_string(),
                    agent_label: policy.agent_label.clone(),
                    title: request
                        .tool_call
                        .fields
                        .title
                        .clone()
                        .filter(|value| !value.trim().is_empty())
                        .unwrap_or_else(|| "Agent tool action".to_owned()),
                    tool_kind: tool_kind_label(request.tool_call.fields.kind).to_owned(),
                    paths: request
                        .tool_call
                        .fields
                        .locations
                        .as_deref()
                        .unwrap_or(&[])
                        .iter()
                        .map(|loc| loc.path.to_string_lossy().into_owned())
                        .collect(),
                    approval_mode: policy.mode,
                };
                let decision = tokio::select! {
                    biased;
                    _ = cancellation.cancelled() => {
                        return Ok(RequestPermissionResponse::new(
                            RequestPermissionOutcome::Cancelled,
                        ));
                    }
                    decision = handler(prompt) => decision,
                };
                decision == AgentApprovalDecision::AllowOnce
            } else {
                false
            }
        }
    };

    if permit {
        let option = allow_once.ok_or_else(|| {
            Error::invalid_request()
                .data("Desktop Agent permission request provides no scoped allow-once option")
        })?;
        return Ok(RequestPermissionResponse::new(
            RequestPermissionOutcome::Selected(SelectedPermissionOutcome::new(
                option.option_id.clone(),
            )),
        ));
    }

    if let Some(option) = reject_once {
        return Ok(RequestPermissionResponse::new(
            RequestPermissionOutcome::Selected(SelectedPermissionOutcome::new(
                option.option_id.clone(),
            )),
        ));
    }

    Ok(RequestPermissionResponse::new(
        RequestPermissionOutcome::Cancelled,
    ))
}

#[cfg(test)]
#[path = "tests/mod.rs"]
mod tests;
