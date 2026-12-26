//! Pure industry-standard wire-protocol media adapters dispatched strictly by `ImageProtocol` and
//! `VideoProtocol` declared in Knovum Cloud's signed registry snapshot.

pub mod gemini;
pub mod openai;
pub mod reference_delivery;
pub mod video_materialize;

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

    match registry::image_protocol(provider_id)? {
        ImageProtocol::OpenAiImages => Some(&OPENAI),
        ImageProtocol::OpenAiChatImages => Some(&OPENAI_CHAT),
        ImageProtocol::GeminiImages => Some(&GEMINI),
    }
}

pub fn resolve_video_capability(
    provider_id: &str,
) -> Option<&'static dyn VideoGenerationCapability> {
    static OPENAI: openai::OpenAiVideoAdapter = openai::OpenAiVideoAdapter;
    static GEMINI: gemini::GeminiVideoAdapter = gemini::GeminiVideoAdapter;

    match registry::video_protocol(provider_id)? {
        VideoProtocol::OpenAiVideos => Some(&OPENAI),
        VideoProtocol::GeminiInteractions => Some(&GEMINI),
    }
}
