//! Pure wire-protocol enums and standard protocol mappings (`OpenAI`, `Anthropic`, `Gemini`,
//! `Ollama`, plus standard image/video wire protocols). Zero vendor-ID matching: which protocols
//! a provider speaks is declared strictly by Knovum Cloud's signed `RegistrySnapshot`.

use genai::adapter::AdapterKind;
use serde::Deserialize;

use crate::contracts::TextModelProtocol;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AuthScheme {
    Bearer,
    AnthropicApiKey,
    GeminiApiKey,
    None,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ListingScheme {
    OpenAiModels,
    AnthropicModels,
    GeminiModels,
    OllamaTags,
    Unsupported,
}

/// Canonical image-generation wire protocols implemented by Knovum Desktop.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImageProtocol {
    #[serde(rename = "openai_images")]
    OpenAiImages,
    #[serde(rename = "openai_chat_images")]
    OpenAiChatImages,
    GeminiImages,
    DashscopeImages,
}

/// Canonical video-generation wire protocols implemented by Knovum Desktop (standard + top BYOK).
#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VideoProtocol {
    #[serde(rename = "openai_videos")]
    OpenAiVideos,
    GeminiInteractions,
    DashscopeVideos,
    ArkVideos,
    MinimaxVideos,
    XaiVideos,
}

pub fn adapter_for_protocol(protocol: Option<TextModelProtocol>) -> Option<AdapterKind> {
    match protocol? {
        TextModelProtocol::OpenAiChat => Some(AdapterKind::OpenAI),
        TextModelProtocol::OpenAiResponses => Some(AdapterKind::OpenAIResp),
        TextModelProtocol::Anthropic => Some(AdapterKind::Anthropic),
        TextModelProtocol::Gemini => Some(AdapterKind::Gemini),
        TextModelProtocol::Ollama => Some(AdapterKind::Ollama),
    }
}

pub fn auth_for_protocol(protocol: Option<TextModelProtocol>, is_local: bool) -> AuthScheme {
    if is_local {
        return AuthScheme::None;
    }
    match protocol {
        Some(TextModelProtocol::Anthropic) => AuthScheme::AnthropicApiKey,
        Some(TextModelProtocol::Gemini) => AuthScheme::GeminiApiKey,
        Some(TextModelProtocol::Ollama) => AuthScheme::None,
        _ => AuthScheme::Bearer,
    }
}

pub fn listing_for_protocol(
    protocol: Option<TextModelProtocol>,
    supports_model_listing: bool,
) -> ListingScheme {
    if !supports_model_listing {
        return ListingScheme::Unsupported;
    }
    match protocol {
        Some(TextModelProtocol::Anthropic) => ListingScheme::AnthropicModels,
        Some(TextModelProtocol::Gemini) => ListingScheme::GeminiModels,
        Some(TextModelProtocol::Ollama) => ListingScheme::OllamaTags,
        Some(TextModelProtocol::OpenAiChat | TextModelProtocol::OpenAiResponses) => {
            ListingScheme::OpenAiModels
        }
        None => ListingScheme::Unsupported,
    }
}
