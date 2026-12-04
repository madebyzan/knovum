use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use oauth2::{PkceCodeChallenge, PkceCodeVerifier};
use ring::rand::{SecureRandom, SystemRandom};
use sha2::{Digest, Sha256};

pub(super) fn new_secret() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    SystemRandom::new()
        .fill(&mut bytes)
        .map_err(|_| "secure-random-unavailable: the system random generator failed".to_owned())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// Tokens and codes are stored and looked up only by this digest; the value itself never persists.
pub(super) fn digest(secret: &str) -> String {
    hex::encode(Sha256::digest(secret.as_bytes()))
}

/// RFC 7636 §4.1: 43–128 characters from the unreserved set. Code challenges share the shape.
pub(super) fn is_pkce_value(value: &str) -> bool {
    (43..=128).contains(&value.len())
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"-._~".contains(&byte))
}

pub(super) fn verifier_matches(verifier: &str, challenge: &str) -> bool {
    // `from_code_verifier_sha256` panics on a verifier outside the RFC 7636 length.
    if !is_pkce_value(verifier) {
        return false;
    }
    let computed =
        PkceCodeChallenge::from_code_verifier_sha256(&PkceCodeVerifier::new(verifier.to_owned()));
    computed.as_str() == challenge
}
