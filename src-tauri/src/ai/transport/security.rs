use crate::ai::contracts::ModelExecutionTarget;
use crate::foundation::app_error::{AppError, AppResult};

#[derive(Debug, Clone)]
pub struct SecurityContext {
    pub provider: String,
    pub model: String,
    pub endpoint: String,
    pub api_key: Option<String>,
    pub temperature: f64,
}

impl SecurityContext {
    pub async fn from_target(target: &ModelExecutionTarget) -> AppResult<Self> {
        let ModelExecutionTarget {
            provider,
            model,
            base_url,
            temperature,
            secret_key,
            ..
        } = target;
        let model = model.trim();
        if model.is_empty() {
            return Err(AppError::not_configured("AI model is not configured."));
        }
        let endpoint = normalize_endpoint(base_url)?;
        let api_key = resolve_secret(provider, secret_key).await?;
        Ok(Self {
            provider: provider.clone(),
            model: model.to_string(),
            endpoint,
            api_key,
            temperature: *temperature,
        })
    }

    pub fn require_api_key(&self) -> AppResult<&str> {
        self.api_key.as_deref().ok_or_else(|| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::NotConfigured,
                format!("API key is missing for provider '{}'.", self.provider),
            )
        })
    }
}

fn normalize_endpoint(base_url: &str) -> AppResult<String> {
    if base_url.trim().is_empty() {
        return Err(AppError::not_configured(
            "AI provider base URL is not configured.",
        ));
    }
    validate_endpoint(base_url)?;
    Ok(base_url.trim().trim_end_matches('/').to_string())
}

pub(crate) fn validate_endpoint(base_url: &str) -> AppResult<reqwest::Url> {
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

/// Normalizes a provider base URL to a fixed API suffix, leaving bases that
/// already point at that suffix untouched.
pub(crate) fn endpoint_with_suffix(raw: &str, suffix: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.ends_with(suffix) {
        trimmed.to_string()
    } else {
        format!("{trimmed}{suffix}")
    }
}

async fn resolve_secret(provider: &str, secret_key: &str) -> AppResult<Option<String>> {
    let key_name = secret_key.trim();
    let is_local = matches!(provider, "ollama" | "lmstudio");
    if is_local && key_name.is_empty() {
        return Ok(None);
    }
    let secret = crate::secrets::read_secret(key_name).await.map_err(|err| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
            err.to_string(),
        )
    })?;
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
