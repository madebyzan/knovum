use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex},
    time::Duration,
};

use knovum_external_agents::{
    AgentApprovalDecision, AgentApprovalRequest, ApprovalHandler,
};
use knovum_foundation::app_error::{AppError, AppResult};
use tauri::{AppHandle, Emitter};
use tokio::sync::oneshot;

use crate::foundation::tauri_events;

const APPROVAL_TIMEOUT: Duration = Duration::from_secs(300);

static PENDING: LazyLock<Mutex<HashMap<String, oneshot::Sender<AgentApprovalDecision>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// Creates an async `ApprovalHandler` that emits interactive approval requests to the desktop shell
/// and awaits the user's explicit AllowOnce / RejectOnce decision (failing closed on timeout).
pub(crate) fn handler(app: AppHandle) -> ApprovalHandler {
    std::sync::Arc::new(move |request: AgentApprovalRequest| {
        let app = app.clone();
        Box::pin(async move {
            let request_id = request.request_id.clone();
            let (tx, rx) = oneshot::channel();
            {
                let mut guard = PENDING
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                guard.insert(request_id.clone(), tx);
            }
            if let Err(error) = app.emit(tauri_events::AGENT_APPROVAL_REQUESTED, &request) {
                log::warn!("Failed to emit agent approval request: {error}");
                remove_pending(&request_id);
                return AgentApprovalDecision::RejectOnce;
            }
            let decision = match tokio::time::timeout(APPROVAL_TIMEOUT, rx).await {
                Ok(Ok(decision)) => decision,
                _ => {
                    remove_pending(&request_id);
                    AgentApprovalDecision::RejectOnce
                }
            };
            let _ = app.emit(tauri_events::AGENT_APPROVAL_RESOLVED, &request_id);
            decision
        })
    })
}

/// Resolves a pending interactive agent approval prompt from the frontend UI.
pub(crate) fn respond(request_id: &str, decision: AgentApprovalDecision) -> AppResult<()> {
    let sender = remove_pending(request_id).ok_or_else(|| {
        AppError::invalid(format!(
            "No pending agent approval request found for '{request_id}'"
        ))
    })?;
    sender
        .send(decision)
        .map_err(|_| AppError::invalid("Agent approval request already ended"))
}

fn remove_pending(request_id: &str) -> Option<oneshot::Sender<AgentApprovalDecision>> {
    PENDING
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .remove(request_id)
}
