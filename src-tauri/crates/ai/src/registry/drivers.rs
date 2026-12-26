//! Pure wire-protocol enums and standard protocol mappings (`OpenAI`, `Anthropic`, `Gemini`,
//! `Ollama`, plus standard image/video wire protocols). Zero vendor-ID matching: which protocols
//! a provider speaks is declared strictly by Knovum Cloud's signed `RegistrySnapshot`.

use genai::adapter::AdapterKind;
use serde::Deserialize;

use crate::contracts::ChatModelProtocol;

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

pub fn adapter_for_protocol(protocol: Option<ChatModelProtocol>) -> Option<AdapterKind> {
    match protocol? {
        ChatModelProtocol::OpenAiChat => Some(AdapterKind::OpenAI),
        ChatModelProtocol::OpenAiResponses => Some(AdapterKind::OpenAIResp),
        ChatModelProtocol::Anthropic => Some(AdapterKind::Anthropic),
        ChatModelProtocol::Gemini => Some(AdapterKind::Gemini),
        ChatModelProtocol::Ollama => Some(AdapterKind::Ollama),
    }
}

pub fn auth_for_protocol(protocol: Option<ChatModelProtocol>, is_local: bool) -> AuthScheme {
    if is_local {
        return AuthScheme::None;
    }
    match protocol {
        Some(ChatModelProtocol::Anthropic) => AuthScheme::AnthropicApiKey,
        Some(ChatModelProtocol::Gemini) => AuthScheme::GeminiApiKey,
        Some(ChatModelProtocol::Ollama) => AuthScheme::None,
        _ => AuthScheme::Bearer,
    }
}

pub fn listing_for_protocol(
    protocol: Option<ChatModelProtocol>,
    supports_model_listing: bool,
) -> ListingScheme {
    if !supports_model_listing {
        return ListingScheme::Unsupported;
    }
    match protocol {
        Some(ChatModelProtocol::Anthropic) => ListingScheme::AnthropicModels,
        Some(ChatModelProtocol::Gemini) => ListingScheme::GeminiModels,
        Some(ChatModelProtocol::Ollama) => ListingScheme::OllamaTags,
        Some(ChatModelProtocol::OpenAiChat | ChatModelProtocol::OpenAiResponses) => {
            ListingScheme::OpenAiModels
        }
        None => ListingScheme::Unsupported,
    }
}
