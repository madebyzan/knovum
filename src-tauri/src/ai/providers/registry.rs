use serde::Serialize;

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

const TEXT: &[ExecutionCapability] = &[ExecutionCapability::TextGeneration];
const TEXT_VISION: &[ExecutionCapability] = &[
    ExecutionCapability::TextGeneration,
    ExecutionCapability::VisionUnderstanding,
];
const TEXT_VISION_IMAGE: &[ExecutionCapability] = &[
    ExecutionCapability::TextGeneration,
    ExecutionCapability::VisionUnderstanding,
    ExecutionCapability::ImageGeneration,
];
const TEXT_VISION_MEDIA: &[ExecutionCapability] = &[
    ExecutionCapability::TextGeneration,
    ExecutionCapability::VisionUnderstanding,
    ExecutionCapability::ImageGeneration,
    ExecutionCapability::VideoGeneration,
];
const MEDIA: &[ExecutionCapability] = &[
    ExecutionCapability::ImageGeneration,
    ExecutionCapability::VideoGeneration,
];

const NO_PRESETS: &[ProviderEndpointPreset] = &[];

const DASHSCOPE_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "China (Beijing)",
        "https://dashscope.aliyuncs.com/compatible-mode/v1/",
    ),
    preset(
        "international",
        "International (Singapore)",
        "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/",
    ),
    preset(
        "coding-plan",
        "Coding Plan (China)",
        "https://coding.dashscope.aliyuncs.com/v1/",
    ),
    preset(
        "coding-plan-intl",
        "Coding Plan (International)",
        "https://coding-intl.dashscope.aliyuncs.com/v1/",
    ),
];

const QIANWENAI_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "pay-as-you-go",
        "Pay-as-you-go",
        "https://maas.qianwenaiapi.com/compatible-mode/v1/",
    ),
    preset(
        "token-plan",
        "Token Plan",
        "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/",
    ),
    preset(
        "cn-beijing",
        "China (Beijing)",
        "https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1/",
    ),
];

const BAIDU_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "pay-as-you-go",
        "Pay-as-you-go",
        "https://qianfan.baidubce.com/v2/",
    ),
    preset(
        "coding-plan",
        "Coding Plan",
        "https://qianfan.baidubce.com/v2/coding/",
    ),
    preset(
        "token-plan",
        "Token Plan",
        "https://qianfan.baidubce.com/v2/tokenplan/personal/",
    ),
];

const DOUBAO_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "China (Beijing)",
        "https://ark.cn-beijing.volces.com/api/v3/",
    ),
    preset(
        "coding-plan",
        "Coding Plan",
        "https://ark.cn-beijing.volces.com/api/coding/v3/",
    ),
    preset(
        "byteplus",
        "International (BytePlus)",
        "https://ark.ap-southeast.bytepluses.com/api/v3/",
    ),
];

const HUNYUAN_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "TokenHub · China",
        "https://tokenhub.tencentmaas.com/v1/",
    ),
    preset(
        "international",
        "TokenHub · International",
        "https://tokenhub-intl.tencentcloudmaas.com/v1/",
    ),
    preset(
        "us",
        "TokenHub · US",
        "https://tokenhub-us.tencentcloudmaas.com/v1/",
    ),
    preset(
        "token-plan-cn",
        "Token Plan · China",
        "https://api.lkeap.cloud.tencent.com/plan/v3/",
    ),
    preset(
        "token-plan-intl",
        "Token Plan · International",
        "https://tokenhub-intl.tencentcloudmaas.com/plan/v3/",
    ),
];

const MOONSHOT_PRESETS: &[ProviderEndpointPreset] = &[
    preset("china", "China", "https://api.moonshot.cn/v1/"),
    preset(
        "international",
        "International",
        "https://api.moonshot.ai/v1/",
    ),
    preset(
        "kimi-code-cn",
        "Kimi Code · China",
        "https://api.kimi.com/coding/v1/",
    ),
    preset(
        "kimi-code-intl",
        "Kimi Code · International",
        "https://api.kimi.ai/coding/v1/",
    ),
];

const ZHIPU_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "China (BigModel)",
        "https://open.bigmodel.cn/api/paas/v4/",
    ),
    preset(
        "coding-plan-cn",
        "Coding Plan · China",
        "https://open.bigmodel.cn/api/coding/paas/v4/",
    ),
    preset(
        "international",
        "International (Z.AI)",
        "https://api.z.ai/api/paas/v4/",
    ),
    preset(
        "coding-plan-intl",
        "Coding Plan · International",
        "https://api.z.ai/api/coding/paas/v4/",
    ),
];

const MINIMAX_PRESETS: &[ProviderEndpointPreset] = &[
    preset("china", "China", "https://api.minimax.cn/v1/"),
    preset(
        "china-minimaxi",
        "China (minimaxi.com)",
        "https://api.minimaxi.com/v1/",
    ),
    preset(
        "international",
        "International",
        "https://api.minimax.io/v1/",
    ),
];

const SILICONFLOW_PRESETS: &[ProviderEndpointPreset] = &[
    preset("china", "China", "https://api.siliconflow.cn/v1/"),
    preset(
        "international",
        "International",
        "https://api.siliconflow.com/v1/",
    ),
];

const STEPFUN_PRESETS: &[ProviderEndpointPreset] = &[
    preset("china", "China", "https://api.stepfun.com/v1/"),
    preset(
        "international",
        "International",
        "https://api.stepfun.ai/v1/",
    ),
    preset(
        "step-plan",
        "Step Plan",
        "https://api.stepfun.ai/step_plan/v1/",
    ),
];

const KLING_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "China (Beijing)",
        "https://api-beijing.klingai.com/",
    ),
    preset(
        "international",
        "International (Singapore)",
        "https://api-singapore.klingai.com/",
    ),
];

const PROVIDERS: &[ProviderDescriptor] = &[
    define_provider(
        ProviderKind::OpenAi,
        "OpenAI",
        "https://api.openai.com/v1/",
        NO_PRESETS,
        TEXT_VISION_IMAGE,
    ),
    define_provider(
        ProviderKind::OpenAiCompatible,
        "OpenAI-compatible",
        "",
        NO_PRESETS,
        TEXT_VISION_IMAGE,
    ),
    define_provider(
        ProviderKind::Anthropic,
        "Anthropic",
        "https://api.anthropic.com/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Gemini,
        "Google Gemini",
        "https://generativelanguage.googleapis.com/v1beta/",
        NO_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::OpenRouter,
        "OpenRouter",
        "https://openrouter.ai/api/v1/",
        NO_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::DashScope,
        "Alibaba Cloud Model Studio",
        "https://dashscope.aliyuncs.com/compatible-mode/v1/",
        DASHSCOPE_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::QianwenAi,
        "Qianwen AI",
        "https://maas.qianwenaiapi.com/compatible-mode/v1/",
        QIANWENAI_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::DeepSeek,
        "DeepSeek",
        "https://api.deepseek.com/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Grok,
        "xAI",
        "https://api.x.ai/v1/",
        NO_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::Groq,
        "Groq",
        "https://api.groq.com/openai/v1/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Mistral,
        "Mistral AI",
        "https://api.mistral.ai/v1/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Together,
        "Together AI",
        "https://api.together.xyz/v1/",
        NO_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::StepFun,
        "StepFun",
        "https://api.stepfun.com/v1/",
        STEPFUN_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Moonshot,
        "Moonshot AI",
        "https://api.moonshot.cn/v1/",
        MOONSHOT_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Doubao,
        "ByteDance ModelArk",
        "https://ark.cn-beijing.volces.com/api/v3/",
        DOUBAO_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::Zhipu,
        "Zhipu AI",
        "https://open.bigmodel.cn/api/paas/v4/",
        ZHIPU_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::SiliconFlow,
        "SiliconFlow",
        "https://api.siliconflow.cn/v1/",
        SILICONFLOW_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::MiniMax,
        "MiniMax",
        "https://api.minimax.cn/v1/",
        MINIMAX_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::Kling,
        "Kling AI",
        "https://api-beijing.klingai.com/",
        KLING_PRESETS,
        MEDIA,
    ),
    define_provider(
        ProviderKind::Ollama,
        "Ollama",
        "http://localhost:11434/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Perplexity,
        "Perplexity AI",
        "https://api.perplexity.ai/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Cohere,
        "Cohere",
        "https://api.cohere.ai/compatibility/v1/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Baidu,
        "Baidu Qianfan",
        "https://qianfan.baidubce.com/v2/",
        BAIDU_PRESETS,
        TEXT_VISION_IMAGE,
    ),
    define_provider(
        ProviderKind::Hunyuan,
        "Tencent TokenHub",
        "https://tokenhub.tencentmaas.com/v1/",
        HUNYUAN_PRESETS,
        TEXT_VISION_MEDIA,
    ),
    define_provider(
        ProviderKind::Baichuan,
        "Baichuan AI",
        "https://api.baichuan-ai.com/v1/",
        NO_PRESETS,
        TEXT,
    ),
    define_provider(
        ProviderKind::SenseNova,
        "SenseNova",
        "https://token.sensenova.cn/v1/",
        NO_PRESETS,
        TEXT_VISION_IMAGE,
    ),
    define_provider(
        ProviderKind::Spark,
        "iFlytek Spark",
        "https://spark-api-open.xf-yun.com/v1/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Cerebras,
        "Cerebras",
        "https://api.cerebras.ai/v1/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::Fireworks,
        "Fireworks AI",
        "https://api.fireworks.ai/inference/v1/",
        NO_PRESETS,
        TEXT_VISION,
    ),
    define_provider(
        ProviderKind::LmStudio,
        "LM Studio",
        "http://localhost:1234/v1/",
        NO_PRESETS,
        TEXT_VISION,
    ),
];

const fn preset(
    id: &'static str,
    label: &'static str,
    base_url: &'static str,
) -> ProviderEndpointPreset {
    ProviderEndpointPreset {
        id,
        label,
        base_url,
    }
}

const fn define_provider(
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
