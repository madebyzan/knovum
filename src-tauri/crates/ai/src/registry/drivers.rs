//! Pure wire-protocol enums and standard protocol mappings (`OpenAI`, `Anthropic`, `Gemini`,
//! `Ollama`). Zero vendor-ID matching: which protocol a provider speaks is declared strictly by
//! Knovum Cloud's `RegistrySnapshot`.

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

#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaDriver {
    None,
    #[serde(rename = "openai")]
    OpenAi,
    #[serde(rename = "openrouter")]
    OpenRouter,
    Gemini,
    #[serde(rename = "dashscope")]
    DashScope,
    #[serde(rename = "qianwenai")]
    QianwenAi,
    Zhipu,
    #[serde(rename = "siliconflow")]
    SiliconFlow,
    Kling,
    Grok,
    Hunyuan,
    Together,
    Moonshot,
    Doubao,
    #[serde(rename = "minimax")]
    MiniMax,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReferenceApi {
    Grok,
    Doubao,
    #[serde(rename = "openrouter")]
    OpenRouter,
    #[serde(rename = "siliconflow")]
    SiliconFlow,
}

pub fn adapter_for_protocol(protocol: Option<ChatModelProtocol>) -> Option<AdapterKind> {
    match protocol? {
        ChatModelProtocol::OpenAiChat | ChatModelProtocol::OpenAiResponses => {
            Some(AdapterKind::OpenAI)
        }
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
