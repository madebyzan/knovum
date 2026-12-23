pub mod chat_image;
pub mod image;
pub mod video;

#[cfg(test)]
mod tests;

pub use chat_image::OpenAiChatImageAdapter;
pub use image::OpenAiImageAdapter;
pub use video::OpenAiVideoAdapter;

/// Normalizes an OpenAI-standard base URL by trimming whitespace and trailing slashes without
/// mutating path prefixes (respecting `/v1`, `/v1/ai`, `/api/v3`, and custom reverse proxies).
pub(crate) fn openai_endpoint(raw: &str) -> &str {
    raw.trim().trim_end_matches('/')
}
