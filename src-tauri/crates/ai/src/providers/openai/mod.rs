pub mod chat_image;
pub mod image;
pub mod video;

#[cfg(test)]
mod tests;

pub use chat_image::OpenAiChatImageAdapter;
pub use image::OpenAiImageAdapter;
pub use video::OpenAiVideoAdapter;

/// Distinguishes direct OpenAI-compatible BYOK endpoints from managed cloud gateways (e.g. Knovum
/// Cloud) that accept extended `resolution`, `audio`, and multi-frame form parameters.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum OpenAiGatewayMode {
    Direct,
    Managed,
}

impl OpenAiGatewayMode {
    pub(crate) fn for_provider(provider: &str) -> Self {
        if crate::registry::is_managed(provider) {
            Self::Managed
        } else {
            Self::Direct
        }
    }
}

/// Normalizes an OpenAI-standard base URL by trimming whitespace and trailing slashes without
/// mutating path prefixes (respecting `/v1`, `/v1/ai`, `/api/v3`, and custom reverse proxies).
pub(crate) fn openai_endpoint(raw: &str) -> &str {
    raw.trim().trim_end_matches('/')
}
