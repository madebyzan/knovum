use serde::Serialize;

use super::descriptors::PROVIDERS;
use crate::ai::contracts::{ChatModelProtocol, ExecutionCapability, ProviderKind};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ProviderEndpointPreset {
    pub id: &'static str,
    pub label: &'static str,
    pub base_url: &'static str,
}

#[derive(Clone, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ProviderDescriptor {
    pub id: ProviderKind,
    pub display_name: &'static str,
    pub default_base_url: &'static str,
    pub endpoint_presets: &'static [ProviderEndpointPreset],
    pub capabilities: &'static [ExecutionCapability],
    pub builtin_agent_protocol: Option<ChatModelProtocol>,
    pub supports_model_listing: bool,
}

pub(super) const fn define_provider(
    kind: ProviderKind,
    display_name: &'static str,
    default_base_url: &'static str,
    endpoint_presets: &'static [ProviderEndpointPreset],
    capabilities: &'static [ExecutionCapability],
) -> ProviderDescriptor {
    ProviderDescriptor {
        id: kind,
        display_name,
        default_base_url,
        endpoint_presets,
        capabilities,
        builtin_agent_protocol: builtin_agent_protocol(kind),
        supports_model_listing: !matches!(kind, ProviderKind::Kling),
    }
}

/// The single wire protocol the Builtin Agent speaks to a provider. It is a
/// property of the provider, never a user choice: OpenAI's own endpoint uses
/// Responses (reasoning items survive across turns), every OpenAI-compatible
/// vendor uses Chat Completions, the rest their native API.
pub const fn builtin_agent_protocol(kind: ProviderKind) -> Option<ChatModelProtocol> {
    match kind {
        ProviderKind::Anthropic => Some(ChatModelProtocol::Anthropic),
        ProviderKind::Gemini => Some(ChatModelProtocol::Gemini),
        ProviderKind::Ollama => Some(ChatModelProtocol::Ollama),
        ProviderKind::DeepSeek => Some(ChatModelProtocol::DeepSeek),
        ProviderKind::Groq => Some(ChatModelProtocol::Groq),
        ProviderKind::Kling => None,
        ProviderKind::OpenAi => Some(ChatModelProtocol::OpenAiResponses),
        ProviderKind::OpenAiCompatible
        | ProviderKind::OpenRouter
        | ProviderKind::DashScope
        | ProviderKind::QianwenAi
        | ProviderKind::Zhipu
        | ProviderKind::SiliconFlow
        | ProviderKind::Grok
        | ProviderKind::Mistral
        | ProviderKind::Together
        | ProviderKind::StepFun
        | ProviderKind::Moonshot
        | ProviderKind::Doubao
        | ProviderKind::MiniMax
        | ProviderKind::Perplexity
        | ProviderKind::Cohere
        | ProviderKind::Baidu
        | ProviderKind::Hunyuan
        | ProviderKind::Baichuan
        | ProviderKind::SenseNova
        | ProviderKind::Spark
        | ProviderKind::Cerebras
        | ProviderKind::Fireworks
        | ProviderKind::LmStudio => Some(ChatModelProtocol::OpenAiChat),
    }
}

pub fn descriptors() -> &'static [ProviderDescriptor] {
    PROVIDERS
}

pub fn descriptor(kind: ProviderKind) -> Option<&'static ProviderDescriptor> {
    PROVIDERS.iter().find(|descriptor| descriptor.id == kind)
}

#[cfg(test)]
#[path = "tests/registry.rs"]
mod tests;
