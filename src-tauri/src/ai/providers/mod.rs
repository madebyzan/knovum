use std::sync::LazyLock;

pub mod dashscope;
mod descriptors;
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
mod presets;
pub mod qianwenai;
pub mod reference_delivery;
pub mod video_materialize;
pub mod registry;
pub mod siliconflow;
pub mod together;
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

use super::contracts::{AiProvider, ProviderKind};

struct NoMediaProvider;
impl AiProvider for NoMediaProvider {}
static NO_MEDIA: NoMediaProvider = NoMediaProvider;

pub fn resolve_provider(kind: ProviderKind) -> &'static dyn AiProvider {
    static OPENAI: LazyLock<OpenAiProvider> =
        LazyLock::new(|| OpenAiProvider::new(ProviderKind::OpenAi));
    static OPENAI_COMPATIBLE: LazyLock<OpenAiProvider> =
        LazyLock::new(|| OpenAiProvider::new(ProviderKind::OpenAiCompatible));
    static OPENROUTER: LazyLock<OpenRouterProvider> = LazyLock::new(OpenRouterProvider::new);
    static GEMINI: LazyLock<GeminiProvider> = LazyLock::new(GeminiProvider::new);
    static DASHSCOPE: LazyLock<DashScopeProvider> = LazyLock::new(DashScopeProvider::new);
    static QIANWENAI: LazyLock<QianwenAiProvider> = LazyLock::new(QianwenAiProvider::new);
    static ZHIPU: LazyLock<ZhipuProvider> = LazyLock::new(ZhipuProvider::new);
    static SILICONFLOW: LazyLock<SiliconFlowProvider> = LazyLock::new(SiliconFlowProvider::new);
    static KLING: LazyLock<KlingProvider> = LazyLock::new(KlingProvider::new);
    static GROK: LazyLock<GrokProvider> = LazyLock::new(GrokProvider::new);
    static HUNYUAN: LazyLock<HunyuanProvider> = LazyLock::new(HunyuanProvider::new);
    static GROQ: LazyLock<OpenAiProvider> =
        LazyLock::new(|| OpenAiProvider::new(ProviderKind::Groq));
    static MISTRAL: LazyLock<OpenAiProvider> =
        LazyLock::new(|| OpenAiProvider::new(ProviderKind::Mistral));
    static TOGETHER: LazyLock<TogetherProvider> = LazyLock::new(TogetherProvider::new);
    static STEPFUN: LazyLock<OpenAiProvider> =
        LazyLock::new(|| OpenAiProvider::new(ProviderKind::StepFun));
    static MOONSHOT: LazyLock<MoonshotProvider> = LazyLock::new(MoonshotProvider::new);
    static DOUBAO: LazyLock<DoubaoProvider> = LazyLock::new(DoubaoProvider::new);
    static MINIMAX: LazyLock<MiniMaxProvider> = LazyLock::new(MiniMaxProvider::new);
    static BAIDU: LazyLock<OpenAiProvider> =
        LazyLock::new(|| OpenAiProvider::new(ProviderKind::Baidu));
    static SENSENOVA: LazyLock<OpenAiProvider> =
        LazyLock::new(|| OpenAiProvider::new(ProviderKind::SenseNova));

    match kind {
        ProviderKind::OpenAi => &*OPENAI,
        ProviderKind::OpenAiCompatible => &*OPENAI_COMPATIBLE,
        ProviderKind::OpenRouter => &*OPENROUTER,
        ProviderKind::Gemini => &*GEMINI,
        ProviderKind::DashScope => &*DASHSCOPE,
        ProviderKind::QianwenAi => &*QIANWENAI,
        ProviderKind::Zhipu => &*ZHIPU,
        ProviderKind::SiliconFlow => &*SILICONFLOW,
        ProviderKind::Kling => &*KLING,
        ProviderKind::Grok => &*GROK,
        ProviderKind::Groq => &*GROQ,
        ProviderKind::Mistral => &*MISTRAL,
        ProviderKind::Together => &*TOGETHER,
        ProviderKind::StepFun => &*STEPFUN,
        ProviderKind::Moonshot => &*MOONSHOT,
        ProviderKind::Doubao => &*DOUBAO,
        ProviderKind::MiniMax => &*MINIMAX,
        ProviderKind::Baidu => &*BAIDU,
        ProviderKind::SenseNova => &*SENSENOVA,
        ProviderKind::Hunyuan => &*HUNYUAN,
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
