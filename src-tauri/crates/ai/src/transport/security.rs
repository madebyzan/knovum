use crate::contracts::{ModelExecutionTarget, PrivacyTier};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

pub use crate::contracts::SecurityContext;

impl SecurityContext {
    pub async fn from_target(target: &ModelExecutionTarget) -> AppResult<Self> {
        let ModelExecutionTarget {
            provider,
            model,
            base_url,
            temperature,
            secret_key,
            privacy_tier,
            ..
        } = target;
        let model = model.trim();
        if model.is_empty() {
            return Err(AppError::not_configured("AI model is not configured."));
        }
        let endpoint = normalize_endpoint(base_url, *privacy_tier)?;
        let api_key = resolve_secret(provider, secret_key).await?;
        Ok(Self {
            provider: provider.clone(),
            model: model.to_string(),
            endpoint,
            api_key,
            temperature: *temperature,
            privacy_tier: *privacy_tier,
        })
    }

    pub fn require_api_key(&self) -> AppResult<&str> {
        self.api_key.as_deref().ok_or_else(|| {
            AppError::new(
                AppErrorCode::NotConfigured,
                format!("API key is missing for provider '{}'.", self.provider),
            )
        })
    }
}

fn normalize_endpoint(base_url: &str, privacy_tier: PrivacyTier) -> AppResult<String> {
    if base_url.trim().is_empty() {
        return Err(AppError::not_configured(
            "AI provider base URL is not configured.",
        ));
    }
    let parsed = validate_endpoint(base_url)?;
    if privacy_tier == PrivacyTier::LocalOnly && !is_loopback_url(&parsed) {
        return Err(AppError::new(
            AppErrorCode::InvalidRequest,
            "Local-only privacy tier requires a loopback AI endpoint (localhost, 127.0.0.1, or ::1)",
        ));
    }
    Ok(base_url.trim().trim_end_matches('/').to_string())
}

pub fn validate_endpoint(base_url: &str) -> AppResult<reqwest::Url> {
    let endpoint = reqwest::Url::parse(base_url.trim())
        .map_err(|_| AppError::invalid("AI provider Base URL is invalid"))?;
    if !matches!(endpoint.scheme(), "http" | "https")
        || endpoint.host_str().is_none()
        || !endpoint.username().is_empty()
        || endpoint.password().is_some()
    {
        return Err(AppError::invalid("AI provider Base URL is invalid"));
    }
    Ok(endpoint)
}

pub fn is_loopback_endpoint(base_url: &str) -> bool {
    validate_endpoint(base_url)
        .map(|url| is_loopback_url(&url))
        .unwrap_or(false)
}

pub fn is_loopback_url(url: &reqwest::Url) -> bool {
    match url.host() {
        Some(url::Host::Domain(host)) => host.eq_ignore_ascii_case("localhost"),
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
}

/// Normalizes a provider base URL to a fixed API suffix, leaving bases that
/// already point at that suffix untouched.
pub fn endpoint_with_suffix(raw: &str, suffix: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.ends_with(suffix) {
        trimmed.to_string()
    } else {
        format!("{trimmed}{suffix}")
    }
}

async fn resolve_secret(provider: &str, secret_key: &str) -> AppResult<Option<String>> {
    let key_name = secret_key.trim();
    let is_local = crate::registry::is_local(provider);
    if is_local && key_name.is_empty() {
        return Ok(None);
    }
    let secret = crate::host::read_secret(key_name)
        .await
        .map_err(|err| AppError::new(AppErrorCode::ProviderRequestFailed, err.to_string()))?;
    match secret.filter(|v| !v.trim().is_empty()) {
        Some(val) => Ok(Some(val)),
        None if is_local => Ok(None),
        None => Err(AppError::not_configured(format!(
            "API key is missing for provider '{provider}'."
        ))),
    }
}

#[cfg(test)]
#[path = "tests/security.rs"]
mod tests;
