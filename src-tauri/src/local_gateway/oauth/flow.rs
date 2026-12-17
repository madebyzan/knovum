use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex},
    time::Duration,
};

use tokio::sync::Notify;
use uuid::Uuid;

use super::{
    super::credentials::{hash_token, mint_prefixed_token},
    contracts::{
        ApprovedGrant, ConsumedAuthCode, EnqueueAuthorizationInput, EnqueuedAuthorization,
        OAuthDecisionOutcome, PendingOAuthAuthorization, WaitOutcome,
    },
    protocol::build_redirect_url,
};
use crate::foundation::local_http::bearer_matches;

const PENDING_TTL_MS: i64 = 300_000;
const AUTH_CODE_TTL_MS: i64 = 60_000;
const OUTCOME_RETENTION_MS: i64 = 60_000;
const MAX_PENDING_AUTHORIZATIONS: usize = 8;
const MAX_ACTIVE_AUTH_CODES: usize = 32;
const AUTH_CODE_PREFIX: &str = "knv_ocde_";

struct PendingAuthorization {
    request_id: String,
    wait_token: String,
    input: EnqueueAuthorizationInput,
    expires_at: i64,
}

struct TerminalOutcome {
    wait_token: String,
    redirect_url: String,
    expires_at: i64,
}

struct IssuedAuthCode {
    payload: ConsumedAuthCode,
    expires_at: i64,
}

#[derive(Default)]
struct OAuthFlowInner {
    pending: VecDeque<PendingAuthorization>,
    outcomes: HashMap<String, TerminalOutcome>,
    codes: HashMap<String, IssuedAuthCode>,
}

#[derive(Clone, Default)]
pub(in crate::local_gateway) struct OAuthFlowStore {
    inner: Arc<Mutex<OAuthFlowInner>>,
    notify: Arc<Notify>,
}

impl OAuthFlowStore {
    pub(in crate::local_gateway) fn enqueue_authorization(
        &self,
        input: EnqueueAuthorizationInput,
        now: i64,
    ) -> Result<EnqueuedAuthorization, &'static str> {
        let mut guard = self.lock();
        if guard.prune(now) {
            self.notify.notify_waiters();
        }
        if guard.pending.len() >= MAX_PENDING_AUTHORIZATIONS {
            return Err("oauth-pending-queue-full");
        }
        let request_id = Uuid::new_v4().to_string();
        let (wait_token, _, _) =
            mint_prefixed_token("knv_ow_").map_err(|_| "gateway-random-unavailable")?;
        guard.pending.push_back(PendingAuthorization {
            request_id: request_id.clone(),
            wait_token: wait_token.clone(),
            input,
            expires_at: now + PENDING_TTL_MS,
        });
        Ok(EnqueuedAuthorization {
            request_id,
            wait_token,
        })
    }

    pub(in crate::local_gateway) fn current_pending(
        &self,
        now: i64,
    ) -> Option<PendingOAuthAuthorization> {
        let mut guard = self.lock();
        if guard.prune(now) {
            self.notify.notify_waiters();
        }
        guard.head_dto()
    }

    pub(in crate::local_gateway) fn approve(
        &self,
        request_id: &str,
        grant: ApprovedGrant,
        now: i64,
    ) -> Result<OAuthDecisionOutcome, String> {
        let mut guard = self.lock();
        guard.prune(now);
        let record = guard
            .take_pending(request_id)
            .ok_or_else(|| "oauth-request-not-found".to_owned())?;
        let (raw_code, _, code_hash) = mint_prefixed_token(AUTH_CODE_PREFIX)?;
        let redirect_url = build_redirect_url(
            &record.input.redirect_uri,
            &[("code", &raw_code)],
            record.input.state.as_deref(),
        )
        .map_err(str::to_owned)?;
        if guard.codes.len() >= MAX_ACTIVE_AUTH_CODES {
            if let Some(oldest_key) = guard
                .codes
                .iter()
                .min_by_key(|(_, entry)| entry.expires_at)
                .map(|(key, _)| key.clone())
            {
                guard.codes.remove(&oldest_key);
            }
        }
        let existing_client_id = record.input.existing_client_id.clone();
        guard.codes.insert(
            code_hash,
            IssuedAuthCode {
                payload: ConsumedAuthCode {
                    oauth_client_id: record.input.oauth_client_id,
                    redirect_uri: record.input.redirect_uri,
                    code_challenge: record.input.code_challenge,
                    resource: record.input.resource,
                    approved_name: grant.name.clone(),
                    approved_access_level: grant.access_level,
                    approved_allowed_space_ids: grant.allowed_space_ids,
                },
                expires_at: now + AUTH_CODE_TTL_MS,
            },
        );
        guard.store_outcome(record.request_id, record.wait_token, redirect_url, now);
        let next_pending = guard.head_dto();
        drop(guard);
        self.notify.notify_waiters();
        Ok(OAuthDecisionOutcome {
            client_id: existing_client_id,
            client_name: grant.name,
            next_pending,
        })
    }

    pub(in crate::local_gateway) fn deny(
        &self,
        request_id: &str,
        now: i64,
    ) -> Result<OAuthDecisionOutcome, String> {
        let mut guard = self.lock();
        guard.prune(now);
        let record = guard
            .take_pending(request_id)
            .ok_or_else(|| "oauth-request-not-found".to_owned())?;
        let existing_client_id = record.input.existing_client_id.clone();
        let client_name = record.input.client_name.clone();
        guard
            .store_error_outcome(record, "access_denied", "User denied authorization", now)
            .map_err(str::to_owned)?;
        let next_pending = guard.head_dto();
        drop(guard);
        self.notify.notify_waiters();
        Ok(OAuthDecisionOutcome {
            client_id: existing_client_id,
            client_name,
            next_pending,
        })
    }

    pub(in crate::local_gateway) async fn wait_for_outcome(
        &self,
        request_id: &str,
        wait_token: &str,
        slice: Duration,
    ) -> WaitOutcome {
        let deadline = tokio::time::Instant::now() + slice;
        loop {
            let now = crate::foundation::clock::unix_time_millis().unwrap_or(0);
            let notified = self.notify.notified();
            tokio::pin!(notified);
            let (wait_ms, pruned) = {
                let mut guard = self.lock();
                let pruned = guard.prune(now);
                let result = match guard.inspect_wait_state(request_id, wait_token, now) {
                    WaitState::Complete(redirect_url) => {
                        if pruned {
                            drop(guard);
                            self.notify.notify_waiters();
                        }
                        return WaitOutcome::Complete { redirect_url };
                    }
                    WaitState::Expired => {
                        if pruned {
                            drop(guard);
                            self.notify.notify_waiters();
                        }
                        return WaitOutcome::Expired;
                    }
                    WaitState::Pending(ms) => {
                        notified.as_mut().enable();
                        ms
                    }
                };
                (result, pruned)
            };
            if pruned {
                self.notify.notify_waiters();
            }
            let request_deadline = tokio::time::Instant::now() + Duration::from_millis(wait_ms);
            let sleep_until = deadline.min(request_deadline);
            tokio::select! {
                () = notified => {}
                () = tokio::time::sleep_until(sleep_until) => {
                    if sleep_until == deadline {
                        return WaitOutcome::Pending;
                    }
                }
            }
        }
    }

    pub(in crate::local_gateway) fn consume_auth_code(
        &self,
        raw_code: &str,
        now: i64,
    ) -> Option<ConsumedAuthCode> {
        if !raw_code.starts_with(AUTH_CODE_PREFIX) {
            return None;
        }
        let mut guard = self.lock();
        guard.prune(now);
        let entry = guard.codes.remove(&hash_token(raw_code))?;
        (entry.expires_at > now).then_some(entry.payload)
    }

    pub(in crate::local_gateway) fn cancel_all(&self, now: i64) -> bool {
        let mut guard = self.lock();
        let had_pending = !guard.pending.is_empty();
        while let Some(record) = guard.pending.pop_front() {
            let _ = guard.store_error_outcome(record, "server_error", "Local gateway stopped", now);
        }
        guard.codes.clear();
        drop(guard);
        self.notify.notify_waiters();
        had_pending
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, OAuthFlowInner> {
        self.inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

enum WaitState {
    Pending(u64),
    Complete(String),
    Expired,
}

impl OAuthFlowInner {
    fn inspect_wait_state(&mut self, request_id: &str, wait_token: &str, now: i64) -> WaitState {
        if let Some(outcome) = self.outcomes.get(request_id) {
            if bearer_matches(&outcome.wait_token, wait_token) {
                return self
                    .outcomes
                    .remove(request_id)
                    .map_or(WaitState::Expired, |item| {
                        WaitState::Complete(item.redirect_url)
                    });
            }
            return WaitState::Expired;
        }
        match self
            .pending
            .iter()
            .find(|item| item.request_id == request_id)
        {
            Some(record) if bearer_matches(&record.wait_token, wait_token) => {
                WaitState::Pending(record.expires_at.saturating_sub(now).max(0) as u64)
            }
            _ => WaitState::Expired,
        }
    }

    fn store_outcome(
        &mut self,
        request_id: String,
        wait_token: String,
        redirect_url: String,
        now: i64,
    ) {
        self.outcomes.insert(
            request_id,
            TerminalOutcome {
                wait_token,
                redirect_url,
                expires_at: now + OUTCOME_RETENTION_MS,
            },
        );
    }

    fn store_error_outcome(
        &mut self,
        record: PendingAuthorization,
        error: &str,
        description: &str,
        now: i64,
    ) -> Result<(), &'static str> {
        let redirect_url = build_redirect_url(
            &record.input.redirect_uri,
            &[("error", error), ("error_description", description)],
            record.input.state.as_deref(),
        )?;
        self.store_outcome(record.request_id, record.wait_token, redirect_url, now);
        Ok(())
    }

    fn prune(&mut self, now: i64) -> bool {
        let mut expired_pending = false;
        let mut kept = VecDeque::with_capacity(self.pending.len());
        while let Some(record) = self.pending.pop_front() {
            if record.expires_at <= now {
                expired_pending = true;
                let _ = self.store_error_outcome(
                    record,
                    "access_denied",
                    "Authorization request expired",
                    now,
                );
            } else {
                kept.push_back(record);
            }
        }
        self.pending = kept;
        self.outcomes.retain(|_, outcome| outcome.expires_at > now);
        self.codes.retain(|_, code| code.expires_at > now);
        expired_pending
    }

    fn take_pending(&mut self, request_id: &str) -> Option<PendingAuthorization> {
        let index = self
            .pending
            .iter()
            .position(|item| item.request_id == request_id)?;
        self.pending.remove(index)
    }

    fn head_dto(&self) -> Option<PendingOAuthAuthorization> {
        let head = self.pending.front()?;
        Some(PendingOAuthAuthorization {
            request_id: head.request_id.clone(),
            client_name: head.input.client_name.clone(),
            redirect_uri: head.input.redirect_uri.clone(),
            suggested_access_level: head.input.suggested_access_level,
            existing_client_id: head.input.existing_client_id.clone(),
            existing_client_name: head.input.existing_client_name.clone(),
            existing_allowed_space_ids: head.input.existing_allowed_space_ids.clone(),
            expires_at: head.expires_at,
            pending_count: self.pending.len() as u32,
        })
    }
}
