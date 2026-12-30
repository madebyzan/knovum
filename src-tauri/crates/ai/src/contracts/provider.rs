use serde::{Deserialize, Serialize};
use std::{borrow::Borrow, fmt, ops::Deref};

use knovum_foundation::app_error::{AppError, AppResult};

/// Returns whether a parsed URL targets a local loopback host (`localhost`, `127.0.0.0/8`, or `::1`).
pub fn is_loopback_url(url: &reqwest::Url) -> bool {
    match url.host() {
        Some(url::Host::Domain(host)) => host.eq_ignore_ascii_case("localhost"),
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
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

/// Data-driven AI provider identifier (e.g. `"openai"`, `"anthropic"`, `"qwen"`, `"ollama"`,
/// or any custom OpenAI-compatible provider key). Replaces the old 30-variant enum fan-out.
#[derive(
    Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, schemars::JsonSchema,
)]
#[serde(try_from = "String", into = "String")]
pub struct ProviderId(String);

impl ts_rs::TS for ProviderId {
    type WithoutGenerics = Self;
    type OptionInnerType = Self;

    fn decl(_cfg: &ts_rs::Config) -> String {
        "type ProviderId = string;".to_owned()
    }

    fn decl_concrete(cfg: &ts_rs::Config) -> String {
        Self::decl(cfg)
    }

    fn name(_cfg: &ts_rs::Config) -> String {
        "ProviderId".to_owned()
    }

    fn inline(_cfg: &ts_rs::Config) -> String {
        "string".to_owned()
    }

    fn inline_flattened(_cfg: &ts_rs::Config) -> String {
        panic!("ProviderId cannot be flattened")
    }

    fn output_path() -> Option<std::path::PathBuf> {
        Some(std::path::PathBuf::from("ai/ProviderId.ts"))
    }
}

impl ProviderId {
    /// Matches Knovum Cloud's canonical provider identifier regex: `/^[a-z0-9][a-z0-9._-]{0,63}$/`.
    pub fn parse(raw: impl AsRef<str>) -> AppResult<Self> {
        let trimmed = raw.as_ref().trim();
        let bytes = trimmed.as_bytes();
        let valid_first = bytes
            .first()
            .is_some_and(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
        let valid_rest = bytes.iter().all(|b| {
            b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'-' | b'_')
        });
        if trimmed.is_empty() || trimmed.len() > 64 || !valid_first || !valid_rest {
            return Err(AppError::invalid(format!(
                "AI provider identifier '{trimmed}' is invalid"
            )));
        }
        Ok(Self(trimmed.to_owned()))
    }

    pub fn from_static(provider_id: &'static str) -> Self {
        Self(provider_id.to_owned())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for ProviderId {
    type Error = AppError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::parse(value)
    }
}

impl From<ProviderId> for String {
    fn from(value: ProviderId) -> Self {
        value.0
    }
}

impl AsRef<str> for ProviderId {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

impl Borrow<str> for ProviderId {
    fn borrow(&self) -> &str {
        &self.0
    }
}

impl Deref for ProviderId {
    type Target = str;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl PartialEq<str> for ProviderId {
    fn eq(&self, other: &str) -> bool {
        self.0 == other
    }
}

impl PartialEq<&str> for ProviderId {
    fn eq(&self, other: &&str) -> bool {
        self.0 == *other
    }
}

impl fmt::Display for ProviderId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

/// Mutually exclusive AI model species.
#[derive(
    Debug,
    Clone,
    Copy,
    Default,
    PartialEq,
    Eq,
    Hash,
    Serialize,
    Deserialize,
    ts_rs::TS,
    schemars::JsonSchema,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum ModelKind {
    #[default]
    Text,
    Image,
    Video,
}

/// Orthogonal capability traits applicable exclusively to `text` models.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ts_rs::TS, schemars::JsonSchema,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum TextModelTrait {
    Vision,
    Tools,
    Reasoning,
}

/// Internal task requirement predicate evaluated against a model's `kind` and `traits`.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ts_rs::TS, schemars::JsonSchema,
)]
#[ts(export_to = "ai/")]
pub enum ExecutionCapability {
    #[serde(rename = "text-generation")]
    TextGeneration,
    #[serde(rename = "tool-calling")]
    ToolCalling,
    #[serde(rename = "vision-understanding")]
    VisionUnderstanding,
    #[serde(rename = "image-generation")]
    ImageGeneration,
    #[serde(rename = "video-generation")]
    VideoGeneration,
}

/// Evaluates whether a model of `kind` with `traits` satisfies a task `capability` requirement.
pub fn model_supports(
    kind: ModelKind,
    traits: &[TextModelTrait],
    capability: ExecutionCapability,
) -> bool {
    match capability {
        ExecutionCapability::TextGeneration => kind == ModelKind::Text,
        ExecutionCapability::ToolCalling => {
            kind == ModelKind::Text && traits.contains(&TextModelTrait::Tools)
        }
        ExecutionCapability::VisionUnderstanding => {
            kind == ModelKind::Text && traits.contains(&TextModelTrait::Vision)
        }
        ExecutionCapability::ImageGeneration => kind == ModelKind::Image,
        ExecutionCapability::VideoGeneration => kind == ModelKind::Video,
    }
}

/// Projects a model's `kind` and `traits` to its derived execution capabilities.
pub fn model_capabilities(kind: ModelKind, traits: &[TextModelTrait]) -> Vec<ExecutionCapability> {
    match kind {
        ModelKind::Text => {
            let mut caps = vec![ExecutionCapability::TextGeneration];
            if traits.contains(&TextModelTrait::Tools) {
                caps.push(ExecutionCapability::ToolCalling);
            }
            if traits.contains(&TextModelTrait::Vision) {
                caps.push(ExecutionCapability::VisionUnderstanding);
            }
            caps
        }
        ModelKind::Image => vec![ExecutionCapability::ImageGeneration],
        ModelKind::Video => vec![ExecutionCapability::VideoGeneration],
    }
}

#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Serialize,
    Deserialize,
    ts_rs::TS,
    schemars::JsonSchema,
)]
#[ts(export_to = "ai/")]
pub enum RoutingPurpose {
    #[serde(rename = "writing")]
    Writing,
    #[serde(rename = "agent")]
    Agent,
    #[serde(rename = "visual-understanding")]
    VisualUnderstanding,
    #[serde(rename = "translation")]
    Translation,
    #[serde(rename = "image-generation")]
    ImageGeneration,
    #[serde(rename = "video-generation")]
    VideoGeneration,
}

impl RoutingPurpose {
    pub const fn execution_capability(self) -> ExecutionCapability {
        match self {
            Self::Writing | Self::Translation => ExecutionCapability::TextGeneration,
            Self::Agent => ExecutionCapability::ToolCalling,
            Self::VisualUnderstanding => ExecutionCapability::VisionUnderstanding,
            Self::ImageGeneration => ExecutionCapability::ImageGeneration,
            Self::VideoGeneration => ExecutionCapability::VideoGeneration,
        }
    }
}

/// The five canonical text wire protocols supported across Rust and Python `agent_runtime`.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum TextModelProtocol {
    #[serde(rename = "openai_chat")]
    OpenAiChat,
    #[serde(rename = "openai_responses")]
    OpenAiResponses,
    Anthropic,
    Gemini,
    Ollama,
}
