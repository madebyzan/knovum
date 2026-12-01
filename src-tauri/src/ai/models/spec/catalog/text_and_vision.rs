//! The providers whose API publishes no image generation and no video
//! generation, and therefore has no model to catalog. Each is verified against
//! its own documentation as of 2026-11-29:
//!
//! - Anthropic - `platform.claude.com/docs`: every current model is "text and
//!   image input, text output", and the API index has no images or videos route.
//! - DeepSeek - `api-docs.deepseek.com`: the endpoint list ends at chat,
//!   responses, files, search, fetch, OCR, ASR and TTS.
//! - Groq - `console.groq.com/docs`: no `images` or `videos` group exists, and
//!   the vision page is explicit that it produces text about pictures.
//! - Mistral - `docs.mistral.ai`: no Images or Videos endpoint; image generation
//!   is only the agent tool `image_generation`, which has no model id, and the
//!   vision page answers "Can I use vision models to generate images? No".
//! - StepFun - `platform.stepfun.com/docs`: no image-generation page and no
//!   video API reference left (the old route 404s); 文搜图 retrieves pictures.
//! - Moonshot / Kimi - `platform.kimi.com/docs`: the index carries chat,
//!   responses, messages, files, batch and cache APIs only.
//! - Ollama - `docs.ollama.com`: no generation route in `openapi.yaml`, and the
//!   model library's image category is empty.
//! - Perplexity - `docs.perplexity.ai`: no generation endpoint; image search is
//!   a retrieval tool.
//! - Cohere - `docs.cohere.com`: Command A Vision "can accept images as input,
//!   but doesn't generate them", and the reference sitemap has no such endpoint.
//! - Baichuan - `platform.baichuan-ai.com/docs`: the docs-v2 section index has no
//!   image or video generation section.
//! - Spark - `www.xfyun.cn/doc/spark/`: image generation lives on HMAC-signed
//!   surfaces of its own (`/v2.1/tti`, the HiDream task API) and video is
//!   avatar-only; neither is an API Knovum speaks.
//! - Cerebras - `inference-docs.cerebras.ai`: no `/images/generations`, no
//!   `/videos`.
//! - Fireworks - `docs.fireworks.ai`: image generation deprecated 2026-06-10, the
//!   old guides 404, and the docs index has no generation page.
//! - LM Studio - `lmstudio.ai/docs`: no image route in any documented endpoint
//!   set.
//!
//! With nothing to catalog, all fourteen share one protocol, and they do not
//! agree on vision: it claims text alone, the one capability every descriptor in
//! `providers/registry.rs` declares for them, and leaves text-versus-vision to
//! the descriptor that is per provider by construction.

use super::{CatalogCell, VendorCatalog, TEXT};
use crate::ai::models::spec::ModelSpec;

pub(super) fn catalog() -> &'static VendorCatalog {
    static CATALOG: CatalogCell = CatalogCell::new(|| VendorCatalog {
        // These providers do not agree on vision: `registry.rs` declares
        // Perplexity, Cohere, Baichuan and Spark text-only and the rest
        // text-plus-vision, and several of those four do document image input.
        // One catalog serves all of them, so it claims only what every one of
        // them does - text - and leaves the text-versus-vision distinction to
        // the provider descriptor, which is per provider by construction.
        protocol: ModelSpec::protocol(TEXT, None, None),
        models: Vec::new(),
    });
    &CATALOG
}
