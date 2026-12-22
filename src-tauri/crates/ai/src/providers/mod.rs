use std::sync::LazyLock;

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
pub mod reference_delivery;
pub mod siliconflow;
pub mod together;
pub mod video_materialize;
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

use crate::{
    contracts::{AiProvider, ExecutionCapability},
    registry::{self, MediaDriver},
};

struct NoMediaProvider;
impl AiProvider for NoMediaProvider {}
static NO_MEDIA: NoMediaProvider = NoMediaProvider;

pub fn resolve_provider(provider_id: &str) -> &'static dyn AiProvider {
    static OPENAI: LazyLock<OpenAiProvider> = LazyLock::new(OpenAiProvider::new);
    static OPENROUTER: LazyLock<OpenRouterProvider> = LazyLock::new(OpenRouterProvider::new);
    static GEMINI: LazyLock<GeminiProvider> = LazyLock::new(GeminiProvider::new);
    static DASHSCOPE: LazyLock<DashScopeProvider> = LazyLock::new(DashScopeProvider::new);
    static QIANWENAI: LazyLock<QianwenAiProvider> = LazyLock::new(QianwenAiProvider::new);
    static ZHIPU: LazyLock<ZhipuProvider> = LazyLock::new(ZhipuProvider::new);
    static SILICONFLOW: LazyLock<SiliconFlowProvider> = LazyLock::new(SiliconFlowProvider::new);
    static KLING: LazyLock<KlingProvider> = LazyLock::new(KlingProvider::new);
    static GROK: LazyLock<GrokProvider> = LazyLock::new(GrokProvider::new);
    static HUNYUAN: LazyLock<HunyuanProvider> = LazyLock::new(HunyuanProvider::new);
    static TOGETHER: LazyLock<TogetherProvider> = LazyLock::new(TogetherProvider::new);
    static MOONSHOT: LazyLock<MoonshotProvider> = LazyLock::new(MoonshotProvider::new);
    static DOUBAO: LazyLock<DoubaoProvider> = LazyLock::new(DoubaoProvider::new);
    static MINIMAX: LazyLock<MiniMaxProvider> = LazyLock::new(MiniMaxProvider::new);

    let capabilities = registry::capabilities(provider_id);
    match registry::media_driver(provider_id) {
        MediaDriver::None => &NO_MEDIA,
        MediaDriver::OpenAi => {
            if capabilities.contains(&ExecutionCapability::ImageGeneration) {
                &*OPENAI
            } else {
                &NO_MEDIA
            }
        }
        MediaDriver::OpenRouter => &*OPENROUTER,
        MediaDriver::Gemini => &*GEMINI,
        MediaDriver::DashScope => &*DASHSCOPE,
        MediaDriver::QianwenAi => &*QIANWENAI,
        MediaDriver::Zhipu => &*ZHIPU,
        MediaDriver::SiliconFlow => &*SILICONFLOW,
        MediaDriver::Kling => &*KLING,
        MediaDriver::Grok => &*GROK,
        MediaDriver::Hunyuan => &*HUNYUAN,
        MediaDriver::Together => &*TOGETHER,
        MediaDriver::Moonshot => &*MOONSHOT,
        MediaDriver::Doubao => &*DOUBAO,
        MediaDriver::MiniMax => &*MINIMAX,
    }
}
