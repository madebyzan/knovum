use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use tokio::{sync::watch, time::Instant};

use super::{
    contracts::{McpClientConsent, McpClientConsentDecision},
    scope::ClientScope,
};

const CONSENT_LIFETIME: Duration = Duration::from_secs(5 * 60);

#[derive(Clone, Debug)]
pub(super) struct AuthorizationRequest {
    pub(super) client_id: String,
    pub(super) redirect_uri: String,
    pub(super) state: Option<String>,
    pub(super) code_challenge: String,
    pub(super) scope: ClientScope,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) enum Decision {
    Approve {
        space_id: String,
        scope: ClientScope,
    },
    Deny,
}

struct PendingConsent {
    prompt: McpClientConsent,
    request: AuthorizationRequest,
    expires_at: Instant,
    decision: watch::Sender<Option<Decision>>,
}

pub(super) struct Waiting {
    pub(super) decision: watch::Receiver<Option<Decision>>,
    pub(super) expires_at: Instant,
}

#[derive(Default)]
pub(super) struct Consents(Mutex<HashMap<String, PendingConsent>>);

impl Consents {
    pub(super) fn open(&self, prompt: McpClientConsent, request: AuthorizationRequest) {
        let (decision, _) = watch::channel(None);
        let pending = PendingConsent {
            prompt,
            request,
            expires_at: Instant::now() + CONSENT_LIFETIME,
            decision,
        };
        self.lock().insert(pending.prompt.id.clone(), pending);
    }

    pub(super) fn list(&self) -> Vec<McpClientConsent> {
        let now = Instant::now();
        self.lock()
            .values()
            .filter(|pending| pending.expires_at > now && pending.decision.borrow().is_none())
            .map(|pending| pending.prompt.clone())
            .collect()
    }

    pub(super) fn waiting(&self, id: &str) -> Option<Waiting> {
        self.lock().get(id).map(|pending| Waiting {
            decision: pending.decision.subscribe(),
            expires_at: pending.expires_at,
        })
    }

    pub(super) fn decide(
        &self,
        id: &str,
        decision: McpClientConsentDecision,
    ) -> Result<(), String> {
        let consents = self.lock();
        let pending = consents
            .get(id)
            .ok_or("mcp-client-consent-closed: the authorization request is no longer open")?;
        let decision = validate(&pending.prompt, &pending.request, decision)?;
        pending.decision.send_replace(Some(decision));
        Ok(())
    }

    pub(super) fn take(&self, id: &str) -> Option<AuthorizationRequest> {
        self.lock().remove(id).map(|pending| pending.request)
    }

    /// Every write replaces or removes one entry whole, so a panic never leaves one torn.
    fn lock(&self) -> MutexGuard<'_, HashMap<String, PendingConsent>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The person may choose a Space and narrow write to read, never grant more than was requested.
fn validate(
    prompt: &McpClientConsent,
    request: &AuthorizationRequest,
    decision: McpClientConsentDecision,
) -> Result<Decision, String> {
    let McpClientConsentDecision::Approve { space_id, write } = decision else {
        return Ok(Decision::Deny);
    };
    if !prompt.spaces.iter().any(|space| space.id == space_id) {
        return Err("mcp-client-consent-space-invalid: choose one of the listed Spaces".into());
    }
    if write && !request.scope.can_write() {
        return Err("mcp-client-consent-scope-invalid: the client did not ask to write".into());
    }
    Ok(Decision::Approve {
        space_id,
        scope: ClientScope::from_write(write),
    })
}
