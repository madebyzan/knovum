//! Pure industry-standard + top high-frequency BYOK video wire-protocol adapters dispatched
//! strictly by `ImageProtocol` and `VideoProtocol` declared in Knovum Cloud's signed snapshot.

pub mod dashscope_image;
pub mod gemini;
pub mod openai;
pub mod reference_delivery;
pub mod video_materialize;
pub mod video_protocols;

use crate::{
    contracts::{ImageGenerationCapability, VideoGenerationCapability},
    registry::{self, ImageProtocol, VideoProtocol},
};

pub fn resolve_image_capability(
    provider_id: &str,
) -> Option<&'static dyn ImageGenerationCapability> {
    static OPENAI: openai::OpenAiImageAdapter = openai::OpenAiImageAdapter;
    static OPENAI_CHAT: openai::OpenAiChatImageAdapter = openai::OpenAiChatImageAdapter;
    static GEMINI: gemini::GeminiImageAdapter = gemini::GeminiImageAdapter;
    static DASHSCOPE: dashscope_image::DashscopeImageAdapter =
        dashscope_image::DashscopeImageAdapter;

    match registry::image_protocol(provider_id)? {
        ImageProtocol::OpenAiImages => Some(&OPENAI),
        ImageProtocol::OpenAiChatImages => Some(&OPENAI_CHAT),
        ImageProtocol::GeminiImages => Some(&GEMINI),
        ImageProtocol::DashscopeImages => Some(&DASHSCOPE),
    }
}

pub fn resolve_video_capability(
    provider_id: &str,
) -> Option<&'static dyn VideoGenerationCapability> {
    static OPENAI: openai::OpenAiVideoAdapter = openai::OpenAiVideoAdapter;
    static GEMINI: gemini::GeminiVideoAdapter = gemini::GeminiVideoAdapter;
    static DASHSCOPE: video_protocols::DashscopeVideoAdapter =
        video_protocols::DashscopeVideoAdapter;
    static ARK: video_protocols::ArkVideoAdapter = video_protocols::ArkVideoAdapter;
    static MINIMAX: video_protocols::MinimaxVideoAdapter = video_protocols::MinimaxVideoAdapter;
    static XAI: video_protocols::XaiVideoAdapter = video_protocols::XaiVideoAdapter;

    match registry::video_protocol(provider_id)? {
        VideoProtocol::OpenAiVideos => Some(&OPENAI),
        VideoProtocol::GeminiInteractions => Some(&GEMINI),
        VideoProtocol::DashscopeVideos => Some(&DASHSCOPE),
        VideoProtocol::ArkVideos => Some(&ARK),
        VideoProtocol::MinimaxVideos => Some(&MINIMAX),
        VideoProtocol::XaiVideos => Some(&XAI),
    }
}
