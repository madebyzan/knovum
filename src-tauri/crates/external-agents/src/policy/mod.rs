use agent_client_protocol::{
    schema::v1::{
        PermissionOptionKind, RequestPermissionOutcome, RequestPermissionRequest,
        RequestPermissionResponse, SelectedPermissionOutcome,
    },
    Error,
};
use tokio_util::sync::CancellationToken;

use crate::{ExternalAgentPermissionPolicy, TaintLevel};

/// Per-session security policy enforcing scoped grants and the monotonic taint ratchet.
#[derive(Debug, Clone)]
pub struct SessionPolicy {
    pub permission_policy: ExternalAgentPermissionPolicy,
    pub taint: TaintLevel,
    pub downgrade_on_untrusted: bool,
}

impl Default for SessionPolicy {
    fn default() -> Self {
        Self {
            permission_policy: ExternalAgentPermissionPolicy::Ask,
            taint: TaintLevel::Clean,
            downgrade_on_untrusted: true,
        }
    }
}

impl SessionPolicy {
    pub fn new(
        permission_policy: ExternalAgentPermissionPolicy,
        downgrade_on_untrusted: bool,
    ) -> Self {
        Self {
            permission_policy,
            taint: TaintLevel::Clean,
            downgrade_on_untrusted,
        }
    }

    pub fn record_taint(&mut self, incoming: TaintLevel) {
        self.taint.elevate(incoming);
        if self.downgrade_on_untrusted
            && self.taint.is_untrusted()
            && self.permission_policy == ExternalAgentPermissionPolicy::WorkspaceScoped
        {
            // Monotonic downgrade: once untrusted external content enters the session,
            // auto-approvals are immediately revoked to break the Lethal Trifecta.
            self.permission_policy = ExternalAgentPermissionPolicy::ReadOnly;
        }
    }

    pub fn effective_policy(&self) -> ExternalAgentPermissionPolicy {
        if self.downgrade_on_untrusted && self.taint.is_untrusted() {
            match self.permission_policy {
                ExternalAgentPermissionPolicy::WorkspaceScoped => {
                    ExternalAgentPermissionPolicy::ReadOnly
                }
                other => other,
            }
        } else {
            self.permission_policy
        }
    }
}

/// Evaluates an ACP permission request under `policy`.
/// Never selects `AllowAlways` and never escalates to `bypassPermissions`/`agent-full-access`.
pub fn authorize(
    request: &RequestPermissionRequest,
    policy: &SessionPolicy,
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

    let permit = match policy.effective_policy() {
        ExternalAgentPermissionPolicy::WorkspaceScoped => true,
        ExternalAgentPermissionPolicy::ReadOnly | ExternalAgentPermissionPolicy::Ask => false,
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
