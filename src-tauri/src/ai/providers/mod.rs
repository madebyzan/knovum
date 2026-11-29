use std::sync::OnceLock;

pub mod dashscope;
pub mod doubao;
pub mod gemini;
pub mod grok;
pub mod hunyuan;
pub mod image_references;
pub mod kling;
pub mod minimax;
pub mod moonshot;
pub mod openai;
pub mod openrouter;
pub mod qianwenai;
pub mod registry;
pub mod siliconflow;
pub mod together;
pub mod video_model_catalog;
pub mod zhipu;

use dashscope::DashScopeProvider;
use doubao::DoubaoProvider;
use gemini::GeminiProvider;
use grok::GrokProvider;
use hunyuan::HunyuanProvider;
use kling::KlingProvider;
use minimax::MiniMaxProvider;
use moonshot::MoonshotProvider;
use openai::OpenAiProvider;
use openrouter::OpenRouterProvider;
use qianwenai::QianwenAiProvider;
use siliconflow::SiliconFlowProvider;
use together::TogetherProvider;
use zhipu::ZhipuProvider;

use super::contracts::{
    AiProvider, ExecutionCapability, ImageGenerationCapability, ImageModelSpec, ModelSpec,
    ProviderKind, VideoGenerationCapability,
};

struct NoMediaProvider;
impl AiProvider for NoMediaProvider {}
static NO_MEDIA: NoMediaProvider = NoMediaProvider;

pub fn resolve_provider(kind: ProviderKind) -> &'static dyn AiProvider {
    static OPENAI: OnceLock<OpenAiProvider> = OnceLock::new();
    static OPENAI_COMPATIBLE: OnceLock<OpenAiProvider> = OnceLock::new();
    static OPENROUTER: OnceLock<OpenRouterProvider> = OnceLock::new();
    static GEMINI: OnceLock<GeminiProvider> = OnceLock::new();
    static DASHSCOPE: OnceLock<DashScopeProvider> = OnceLock::new();
    static QIANWENAI: OnceLock<QianwenAiProvider> = OnceLock::new();
    static ZHIPU: OnceLock<ZhipuProvider> = OnceLock::new();
    static SILICONFLOW: OnceLock<SiliconFlowProvider> = OnceLock::new();
    static KLING: OnceLock<KlingProvider> = OnceLock::new();
    static GROK: OnceLock<GrokProvider> = OnceLock::new();
    static HUNYUAN: OnceLock<HunyuanProvider> = OnceLock::new();
    static GROQ: OnceLock<OpenAiProvider> = OnceLock::new();
    static MISTRAL: OnceLock<OpenAiProvider> = OnceLock::new();
    static TOGETHER: OnceLock<TogetherProvider> = OnceLock::new();
    static STEPFUN: OnceLock<OpenAiProvider> = OnceLock::new();
    static MOONSHOT: OnceLock<MoonshotProvider> = OnceLock::new();
    static DOUBAO: OnceLock<DoubaoProvider> = OnceLock::new();
    static MINIMAX: OnceLock<MiniMaxProvider> = OnceLock::new();
    static BAIDU: OnceLock<OpenAiProvider> = OnceLock::new();
    static SENSENOVA: OnceLock<OpenAiProvider> = OnceLock::new();

    match kind {
        ProviderKind::OpenAi => OPENAI.get_or_init(|| OpenAiProvider::new(ProviderKind::OpenAi)),
        ProviderKind::OpenAiCompatible => {
            OPENAI_COMPATIBLE.get_or_init(|| OpenAiProvider::new(ProviderKind::OpenAiCompatible))
        }
        ProviderKind::OpenRouter => OPENROUTER.get_or_init(OpenRouterProvider::new),
        ProviderKind::Gemini => GEMINI.get_or_init(GeminiProvider::new),
        ProviderKind::DashScope => DASHSCOPE.get_or_init(DashScopeProvider::new),
        ProviderKind::QianwenAi => QIANWENAI.get_or_init(QianwenAiProvider::new),
        ProviderKind::Zhipu => ZHIPU.get_or_init(ZhipuProvider::new),
        ProviderKind::SiliconFlow => SILICONFLOW.get_or_init(SiliconFlowProvider::new),
        ProviderKind::Kling => KLING.get_or_init(KlingProvider::new),
        ProviderKind::Grok => GROK.get_or_init(GrokProvider::new),
        ProviderKind::Groq => GROQ.get_or_init(|| OpenAiProvider::new(ProviderKind::Groq)),
        ProviderKind::Mistral => MISTRAL.get_or_init(|| OpenAiProvider::new(ProviderKind::Mistral)),
        ProviderKind::Together => TOGETHER.get_or_init(TogetherProvider::new),
        ProviderKind::StepFun => STEPFUN.get_or_init(|| OpenAiProvider::new(ProviderKind::StepFun)),
        ProviderKind::Moonshot => MOONSHOT.get_or_init(MoonshotProvider::new),
        ProviderKind::Doubao => DOUBAO.get_or_init(DoubaoProvider::new),
        ProviderKind::MiniMax => MINIMAX.get_or_init(MiniMaxProvider::new),
        ProviderKind::Baidu => BAIDU.get_or_init(|| OpenAiProvider::new(ProviderKind::Baidu)),
        ProviderKind::SenseNova => {
            SENSENOVA.get_or_init(|| OpenAiProvider::new(ProviderKind::SenseNova))
        }
        ProviderKind::Hunyuan => HUNYUAN.get_or_init(HunyuanProvider::new),
        ProviderKind::Anthropic
        | ProviderKind::DeepSeek
        | ProviderKind::Ollama
        | ProviderKind::Perplexity
        | ProviderKind::Cohere
        | ProviderKind::Baichuan
        | ProviderKind::Spark
        | ProviderKind::Cerebras
        | ProviderKind::Fireworks
        | ProviderKind::LmStudio => &NO_MEDIA,
    }
}

/// Effective media behavior is the intersection of a concrete Provider adapter and model ID.
pub fn model_spec(kind: ProviderKind, model: &str) -> ModelSpec {
    let provider = resolve_provider(kind);
    let image = provider.as_image_generation().map(|adapter| {
        ImageModelSpec::from_reference_support(adapter.reference_support(kind.as_str(), model))
    });
    let video = provider
        .as_video_generation()
        .and_then(|adapter| adapter.model_spec(model));
    ModelSpec { image, video }
}

pub fn supports_execution(kind: ProviderKind, capability: ExecutionCapability) -> bool {
    let provider = resolve_provider(kind);
    match capability {
        ExecutionCapability::ImageGeneration => provider.as_image_generation().is_some(),
        ExecutionCapability::VideoGeneration => provider.as_video_generation().is_some(),
        other => registry::descriptor(kind)
            .is_some_and(|descriptor| descriptor.capabilities.contains(&other)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn media_capabilities_require_an_adapter_and_exact_model_spec() {
        assert!(model_spec(ProviderKind::Anthropic, "claude").image.is_none());
        assert!(model_spec(ProviderKind::DashScope, "wan2.2-kf2v-flash").video.is_some());
        assert!(model_spec(ProviderKind::DashScope, "unlisted-video").video.is_none());
        assert!(supports_execution(
            ProviderKind::DashScope,
            ExecutionCapability::VideoGeneration
        ));
        assert!(!supports_execution(
            ProviderKind::Anthropic,
            ExecutionCapability::VideoGeneration
        ));
    }
}
