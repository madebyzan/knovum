use super::PrivacyTier;

#[derive(Debug, Clone)]
pub struct SecurityContext {
    pub provider: String,
    pub model: String,
    pub endpoint: String,
    pub api_key: Option<String>,
    pub temperature: f64,
    pub privacy_tier: PrivacyTier,
}
