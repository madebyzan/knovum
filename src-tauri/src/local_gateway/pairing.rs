use std::sync::{Arc, Mutex};

use ring::rand::{SecureRandom, SystemRandom};

use super::contracts::{CreatePairingChallengeRequest, GatewayAccessLevel, PairingChallenge};

const PAIRING_TTL_MS: i64 = 180 * 1_000;
const MAX_FAILED_ATTEMPTS: u8 = 5;
const CODE_ALPHABET: &[u8] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

#[derive(Clone)]
struct PendingChallenge {
    code: String,
    label: String,
    access_level: GatewayAccessLevel,
    allowed_space_ids: Option<Vec<String>>,
    expires_at: i64,
    failed_attempts: u8,
}

#[derive(Clone, Default)]
pub(super) struct PairingStore {
    inner: Arc<Mutex<Option<PendingChallenge>>>,
}

impl PairingStore {
    pub(super) fn create(
        &self,
        request: CreatePairingChallengeRequest,
        now_ms: i64,
    ) -> Result<PairingChallenge, String> {
        let label = super::credentials::validate_client_name(&request.label)?;
        let allowed_space_ids = super::credentials::sanitize_space_ids(request.allowed_space_ids)?;
        let code = generate_code()?;
        let expires_at = now_ms + PAIRING_TTL_MS;
        let challenge = PendingChallenge {
            code: code.clone(),
            label: label.clone(),
            access_level: request.access_level,
            allowed_space_ids: allowed_space_ids.clone(),
            expires_at,
            failed_attempts: 0,
        };
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        *guard = Some(challenge);
        Ok(PairingChallenge {
            code,
            label,
            access_level: request.access_level,
            allowed_space_ids,
            expires_at,
        })
    }

    pub(super) fn current(&self, now_ms: i64) -> Option<PairingChallenge> {
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let challenge = guard.as_ref()?;
        if challenge.expires_at < now_ms {
            *guard = None;
            return None;
        }
        Some(PairingChallenge {
            code: challenge.code.clone(),
            label: challenge.label.clone(),
            access_level: challenge.access_level,
            allowed_space_ids: challenge.allowed_space_ids.clone(),
            expires_at: challenge.expires_at,
        })
    }

    pub(super) fn cancel(&self) {
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        *guard = None;
    }

    pub(super) fn consume(
        &self,
        submitted_code: &str,
        now_ms: i64,
    ) -> Result<PairingChallenge, String> {
        let normalized: String = submitted_code
            .chars()
            .filter(|ch| !ch.is_whitespace() && *ch != '-')
            .map(|ch| ch.to_ascii_uppercase())
            .collect();
        let mut guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let Some(pending) = guard.as_mut() else {
            return Err("pairing-challenge-unavailable".into());
        };
        if pending.expires_at < now_ms {
            *guard = None;
            return Err("pairing-challenge-expired".into());
        }
        let expected_plain: String = pending.code.chars().filter(|ch| *ch != '-').collect();
        if !crate::foundation::local_http::bearer_matches(&expected_plain, &normalized) {
            pending.failed_attempts += 1;
            if pending.failed_attempts >= MAX_FAILED_ATTEMPTS {
                *guard = None;
                return Err("pairing-challenge-locked".into());
            }
            return Err("pairing-code-invalid".into());
        }
        let matched = guard.take().expect("checked pending challenge");
        Ok(PairingChallenge {
            code: matched.code,
            label: matched.label,
            access_level: matched.access_level,
            allowed_space_ids: matched.allowed_space_ids,
            expires_at: matched.expires_at,
        })
    }
}

fn generate_code() -> Result<String, String> {
    let mut bytes = [0u8; 8];
    SystemRandom::new()
        .fill(&mut bytes)
        .map_err(|_| "pairing-random-unavailable".to_owned())?;
    let chars: String = bytes
        .iter()
        .map(|byte| CODE_ALPHABET[(*byte as usize) % CODE_ALPHABET.len()] as char)
        .collect();
    Ok(format!("{}-{}", &chars[..4], &chars[4..]))
}
