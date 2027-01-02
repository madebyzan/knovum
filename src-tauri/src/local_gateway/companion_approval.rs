use std::sync::{Arc, Mutex};

use tokio::sync::oneshot;

use super::contracts::{GatewayAccessLevel, IssuedGatewayClient, PendingCompanionApproval};

pub(super) const COMPANION_APPROVAL_TTL_MS: i64 = 120 * 1_000;

pub(super) enum CompanionApprovalOutcome {
    Approved(IssuedGatewayClient),
    Denied,
    Superseded,
}

struct ActiveApproval {
    pending: PendingCompanionApproval,
    responder: Option<oneshot::Sender<CompanionApprovalOutcome>>,
}

/// Holds at most one pending desktop-approval handshake initiated by the official Chrome companion
/// extension, avoiding pairing-code copy/paste while keeping explicit user consent in Knovum.
#[derive(Clone, Default)]
pub(super) struct CompanionApprovalStore {
    inner: Arc<Mutex<Option<ActiveApproval>>>,
}

impl CompanionApprovalStore {
    pub(super) fn enqueue(
        &self,
        client_name: String,
        extension_id: String,
        now_ms: i64,
    ) -> (
        PendingCompanionApproval,
        oneshot::Receiver<CompanionApprovalOutcome>,
    ) {
        let pending = PendingCompanionApproval {
            request_id: uuid::Uuid::new_v4().to_string(),
            client_name,
            extension_id,
            suggested_access_level: GatewayAccessLevel::ReadWrite,
            expires_at: now_ms + COMPANION_APPROVAL_TTL_MS,
        };
        let (tx, rx) = oneshot::channel();
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(mut previous) = guard.take() {
            if let Some(prev_tx) = previous.responder.take() {
                let _ = prev_tx.send(CompanionApprovalOutcome::Superseded);
            }
        }
        *guard = Some(ActiveApproval {
            pending: pending.clone(),
            responder: Some(tx),
        });
        (pending, rx)
    }

    pub(super) fn current(&self, now_ms: i64) -> Option<PendingCompanionApproval> {
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let active = guard.as_ref()?;
        if active.pending.expires_at <= now_ms {
            *guard = None;
            return None;
        }
        Some(active.pending.clone())
    }

    pub(super) fn approve(
        &self,
        request_id: &str,
        issued: IssuedGatewayClient,
        now_ms: i64,
    ) -> Result<(), String> {
        let (_, responder) = self.take_matching(request_id, now_ms)?;
        if let Some(tx) = responder {
            let _ = tx.send(CompanionApprovalOutcome::Approved(issued));
        }
        Ok(())
    }

    pub(super) fn deny(&self, request_id: &str, now_ms: i64) -> Result<String, String> {
        let (client_name, responder) = self.take_matching(request_id, now_ms)?;
        if let Some(tx) = responder {
            let _ = tx.send(CompanionApprovalOutcome::Denied);
        }
        Ok(client_name)
    }

    pub(super) fn cancel_if_matches(&self, request_id: &str) -> bool {
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let matches = guard
            .as_ref()
            .is_some_and(|active| active.pending.request_id == request_id);
        if matches {
            *guard = None;
        }
        matches
    }

    pub(super) fn clear(&self) -> bool {
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(mut active) = guard.take() {
            if let Some(tx) = active.responder.take() {
                let _ = tx.send(CompanionApprovalOutcome::Denied);
            }
            return true;
        }
        false
    }

    fn take_matching(
        &self,
        request_id: &str,
        now_ms: i64,
    ) -> Result<(String, Option<oneshot::Sender<CompanionApprovalOutcome>>), String> {
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let Some(active) = guard.as_ref() else {
            return Err("companion-approval-unavailable".into());
        };
        if active.pending.expires_at <= now_ms {
            *guard = None;
            return Err("companion-approval-expired".into());
        }
        if active.pending.request_id != request_id {
            return Err("companion-approval-mismatch".into());
        }
        let mut active = guard.take().expect("checked active companion approval");
        Ok((active.pending.client_name, active.responder.take()))
    }
}
